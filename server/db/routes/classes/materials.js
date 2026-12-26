const express = require('express');
const { Material } = require("../../models/Material");
const { Subject } = require("../../models/Subject");
const { Class } = require("../../models/Class");
const { UserInfo } = require('../../models/User');
const paths = require('../paths.js');
const { byId, inOrder } = require('../../legacyReferences');
const { webAddress } = require('../../materialLinks');

const router = express.Router();

// Before migration, the only ownership references live on the class and
// subject. Never infer class access from a material or a reply on its own.
async function findClass({ classid, subjectid, materialid }) {
  const fields = 'students teachers subjects material';
  if (classid) return Class.findById(classid, fields).lean();
  if (subjectid) return Class.findOne({ subjects: subjectid }, fields).lean();
  const group = await Class.findOne({ material: materialid }, fields).lean();
  if (group) return group;
  const subject = await Subject.findOne({ material: materialid }, '_id').lean();
  return subject && Class.findOne({ subjects: subject._id }, fields).lean();
}

router.post(paths.dbGet, async (req, res) => {
  try {
    const { classid, subjectid, materialid } = req.body;
    if (!req.user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!classid && !subjectid && !materialid) return res.status(400).json({ error: req.t("errors.classid_required") });

    const group = await findClass(req.body);
    if (!group) return res.status(404).json({ error: req.t("errors.material_not_found") });
    const member = id => id.equals(req.user.userinfo_id);
    if (!group.students.some(member) && !group.teachers.some(member)) {
      return res.status(403).json({ error: req.t("errors.class_access_denied") });
    }
    if (subjectid && !group.subjects.some(id => id.equals(subjectid))) {
      return res.status(404).json({ error: req.t("errors.subject_not_found") });
    }

    const parents = subjectid ? [subjectid] : group.subjects;
    const subjects = await byId(Subject, parents, { fields: 'material' });
    const links = subjectid ? [] : group.material;
    for (const subject of inOrder(parents, subjects)) links.push(...subject.material);
    const ids = [...new Set(links.filter(id => !materialid || id.equals(materialid)).map(String))];
    const rows = inOrder(ids, await byId(Material, ids)).filter(item => webAddress(item.url));
    if (materialid && !rows.length) return res.status(404).json({ error: req.t("errors.material_not_found") });
    return res.json({ success: true, data: materialid ? rows[0] : rows });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.get_materials") });
  }
});

router.post(paths.dbCreate, async (req, res) => {
  try {
    const user = req.user;
    const { classid, subjectid } = req.body;

    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!classid) return res.status(400).json({ error: req.t("errors.classid_required") });

    const userInfo = await UserInfo.findOne({ _id: user.userinfo_id });
    if (!userInfo) return res.status(404).json({ error: req.t("errors.user_not_found") });

    const classInfo = await Class.findOne({ _id: classid });
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });
    if (!classInfo.teachers.some(t => t.equals(userInfo._id))) return res.status(403).json({ error: req.t("errors.material_create_teacher_only") });

    let subjectInfo = null;
    if (subjectid) {
      subjectInfo = await Subject.findOne({ _id: subjectid });
      if (!subjectInfo) return res.status(404).json({ error: req.t("errors.subject_not_found") });
      if (!classInfo.subjects.some(subject => subject.equals(subjectInfo._id))) {
        return res.status(403).json({ error: req.t("errors.class_access_denied") });
      }
    }

    const { title, description, type, url } = req.body;
    if (!title) return res.status(400).json({ error: req.t("errors.material_title_required") });
    if (!description) return res.status(400).json({ error: req.t("errors.material_description_required") });
    if (!webAddress(url)) return res.status(400).json({ error: req.t("errors.material_url_required") });

    const newMaterial = new Material({
        title,
        description,
        type: type || 'file',
        url,
        addedAt: new Date().toISOString(),
        editedAt: Date.now(),
    });
    await newMaterial.save();

    if (subjectInfo) {
      subjectInfo.material.push(newMaterial._id);
      await subjectInfo.save();
    }

    classInfo.material.push(newMaterial._id);
    await classInfo.save();

    res.json({ success: true, data: newMaterial._id });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.create_material") });
  }
});

router.post(paths.dbDelete, async (req, res) => {
  try {
    const user = req.user;
    const { materialid } = req.body;

    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!materialid) return res.status(400).json({ error: req.t("errors.materialid_required") });

    const userInfo = await UserInfo.findOne({ _id: user.userinfo_id });
    if (!userInfo) return res.status(404).json({ error: req.t("errors.user_not_found") });

    const classInfo = await Class.findOne({ material: materialid });
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });
    if (!classInfo.teachers.some(t => t.equals(userInfo._id))) return res.status(403).json({ error: req.t("errors.material_delete_teacher_only") });

    const subjectInfo = await Subject.findOne({ _id: { $in: classInfo.subjects }, material: materialid });

    //remove material from class
    classInfo.material = classInfo.material.filter(m => m.toString() !== materialid);
    await classInfo.save();
    
    //remove material from subject if exists
    if (subjectInfo) {
      subjectInfo.material = subjectInfo.material.filter(m => m.toString() !== materialid);
      await subjectInfo.save();
    }

    await Material.deleteOne({ _id: materialid });

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.delete_material") });
  }
});

router.post(paths.dbUpdate, async (req, res) => {
  try {
    const user = req.user;
    const { materialid, title, description, type, url } = req.body;

    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!materialid) return res.status(400).json({ error: req.t("errors.materialid_required") });

    const userInfo = await UserInfo.findOne({ _id: user.userinfo_id });
    if (!userInfo) return res.status(404).json({ error: req.t("errors.user_not_found") });

    const classInfo = await Class.findOne({ material: materialid });
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });
    if (!classInfo.teachers.some(t => t.equals(userInfo._id))) return res.status(403).json({ error: req.t("errors.material_update_teacher_only") });

    const material = await Material.findOne({ _id: materialid });
    if (!material) return res.status(404).json({ error: req.t("errors.material_not_found") });

    if (title !== undefined) material.title = title;
    if (description !== undefined) material.description = description;
    if (type !== undefined) material.type = type;
    if (url !== undefined) {
      if (!webAddress(url)) return res.status(400).json({ error: req.t("errors.material_url_required") });
      material.url = url;
    }
    material.editedAt = Date.now();

    if (title === undefined && description === undefined && type === undefined && url === undefined) {
      return res.status(400).json({ error: req.t("errors.no_fields_to_update") });
    }

    await material.save();

    res.json({ success: true, data: material });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.update_material") });
  }
});

module.exports = router;
