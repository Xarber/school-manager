const express = require('express');
const multer = require('multer');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const { UserInfo } = require('../../models/User');
const { Class } = require('../../models/Class');
const { File } = require('../../models/File');
const { parallel } = require('../../legacyRollout');
const { RequestError } = require('../../records');
const {
  saveAttachment, downloadAttachment, deleteAttachment,
  movedFileGroup, liveAttachment, removeLiveAttachment,
} = require('../../legacyFiles');
const paths = require('../paths.js');

const router = express.Router();
const FILES_DIRECTORY = path.join(__dirname, '..', '..', 'files');
const MAX_FILE_SIZE = Math.min(Math.max(Number(process.env.UPLOAD_LIMIT) || 25, 1), 50) * 1024 * 1024;
const ALLOWED_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'video/mp4']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (req, file, callback) => {
    callback(null, ALLOWED_TYPES.has(file.mimetype));
  },
});

function uploadsEnabled() {
  return String(process.env.ALLOW_UPLOADS).toLowerCase() === 'true';
}

function safeDownloadName(name) {
  return String(name || 'download').replace(/[\r\n"\\/]/g, '_').slice(0, 120);
}

async function getClassMember(req, res, requireTeacher = false) {
  if (!req.user) {
    res.status(401).json({ error: req.t('errors.not_authenticated') });
    return null;
  }

  const userInfo = await UserInfo.findById(req.user.userinfo_id);
  if (!userInfo) {
    res.status(404).json({ error: req.t('errors.user_not_found') });
    return null;
  }

  const classid = req.body?.classid;
  if (typeof classid !== 'string' || !/^[a-f0-9]{24}$/.test(classid)) {
    res.status(400).json({ error: req.t('errors.classid_required') });
    return null;
  }

  const moved = parallel() && await movedFileGroup(req, classid);
  const classData = moved || await Class.findById(classid);
  if (!classData) {
    res.status(404).json({ error: req.t('errors.class_not_found') });
    return null;
  }

  const isTeacher = classData.teachers.some(id => String(id) === userInfo.id);
  const isStudent = classData.students.some(id => String(id) === userInfo.id);
  if ((requireTeacher && !isTeacher) || (!requireTeacher && !isTeacher && !isStudent)) {
    res.status(403).json({ error: requireTeacher ? req.t('errors.file_upload_teacher_only') : req.t('errors.class_access_denied') });
    return null;
  }

  return { userInfo, classData };
}

router.post(paths.dbGet, async (req, res) => {
  try {
    const member = await getClassMember(req, res);
    if (!member) return;

    const fileid = req.body?.fileid;
    if (typeof fileid !== 'string' || !fileid) return res.status(400).json({ error: req.t('errors.fileid_required') });

    if (member.classData.service) return await liveAttachment(member.classData, fileid, res);

    const fileData = await File.findById(fileid);
    if (!fileData) return res.status(404).json({ error: req.t('errors.file_not_found') });
    if (!member.classData.files.some(id => id.equals(fileData._id))) {
      return res.status(403).json({ error: req.t('errors.file_access_denied') });
    }

    if (fileData.xcenter) return await downloadAttachment(req, member.classData, fileData, res);

    const filePath = path.join(FILES_DIRECTORY, fileData._id.toString());
    await fsp.access(filePath, fs.constants.R_OK);
    res.setHeader('Content-Type', fileData.mimetype);
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName(fileData.name)}"`);
    fs.createReadStream(filePath).on('error', error => res.destroy(error)).pipe(res);
  } catch (error) {
    if (res.headersSent) return res.destroy();
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    res.status(500).json({ error: req.t('errors.request_responses.fail.get_file') });
  }
});

router.post(paths.dbCreate, upload.single('file'), async (req, res) => {
  try {
    if (!uploadsEnabled()) return res.status(403).json({ error: req.t('errors.file_uploads_disabled') });

    const member = await getClassMember(req, res, true);
    if (!member) return;
    const file = req.file;
    if (!file) return res.status(400).json({ error: req.t('errors.file_not_found') });
    if (!ALLOWED_TYPES.has(file.mimetype)) return res.status(400).json({ error: 'This file type is not allowed.' });

    const doc = new File({
      name: safeDownloadName(file.originalname).slice(0, 50),
      mimetype: file.mimetype,
      size: file.size,
      author: member.userInfo._id,
      addedAt: new Date().toISOString(),
      editedAt: Date.now(),
    });

    if (parallel()) {
      await saveAttachment(req, member.classData, doc);
      return res.json({ success: true, data: doc._id });
    }

    await doc.save();
    try {
      await fsp.mkdir(FILES_DIRECTORY, { recursive: true });
      await fsp.writeFile(path.join(FILES_DIRECTORY, doc._id.toString()), file.buffer, { flag: 'wx' });
      await Class.updateOne({ _id: member.classData._id }, { $addToSet: { files: doc._id } });
    } catch (error) {
      await fsp.unlink(path.join(FILES_DIRECTORY, doc._id.toString())).catch(() => {});
      await File.deleteOne({ _id: doc._id });
      throw error;
    }

    return res.json({ success: true, data: doc._id });
  } catch (error) {
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    return res.status(500).json({ error: req.t('errors.request_responses.fail.create_file') });
  }
});

router.post(paths.dbDelete, async (req, res) => {
  try {
    const member = await getClassMember(req, res, true);
    if (!member) return;

    const fileid = req.body?.fileid;
    if (typeof fileid !== 'string' || !fileid) return res.status(400).json({ error: req.t('errors.fileid_required') });

    if (member.classData.service) {
      await removeLiveAttachment(req, member.classData, fileid);
      return res.json({ success: true });
    }

    const fileData = await File.findById(fileid);
    if (!fileData) return res.status(404).json({ error: req.t('errors.file_not_found') });
    if (!member.classData.files.some(id => id.equals(fileData._id))) {
      return res.status(403).json({ error: req.t('errors.file_access_denied') });
    }

    if (fileData.xcenter) {
      await deleteAttachment(req, member.classData, fileData);
    } else {
      const filePath = path.join(FILES_DIRECTORY, fileData._id.toString());
      await fsp.unlink(filePath).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await Class.updateOne({ _id: member.classData._id }, { $pull: { files: fileData._id } });
    await File.deleteOne({ _id: fileData._id });

    return res.json({ success: true });
  } catch (error) {
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    return res.status(500).json({ error: req.t('errors.request_responses.fail.delete_file') });
  }
});

router.post(paths.dbUpdate, (req, res) => {
  res.status(500).json({ error: req.t('errors.not_implemented') });
});

module.exports = router;
