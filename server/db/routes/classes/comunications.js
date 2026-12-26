const express = require('express');
const { Comunication } = require("../../models/Comunication");
const { Class } = require("../../models/Class");
const { UserInfo } = require('../../models/User');
const paths = require('../paths.js');
const { idGenerate } = require('../../idgenerator');
const { ComunicationResponse } = require('../../models/ComunicationResponse.js');

const { byId, inOrder, members } = require('../../legacyReferences');
const router = express.Router();

router.post(paths.dbGet, async (req, res) => {
  try {
    const user = req.user;
    const { classid, comunicationid, summary } = req.body;
    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!classid && !comunicationid) return res.status(400).json({ error: req.t("errors.classid_or_comunicationid_required") });

    const viewer = user.userinfo_id;
    if (!await UserInfo.exists({ _id: viewer })) return res.status(404).json({ error: req.t("errors.user_not_found") });
    const classInfo = await Class.findOne({
      ...(classid && { _id: classid }),
      ...(comunicationid && { comunications: comunicationid }),
    }).select('teachers students comunications').lean();
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });

    const teacher = !user.parent && classInfo.teachers.some(id => id.equals(viewer));
    if (!teacher && !classInfo.students.some(id => id.equals(viewer))) {
      return res.status(403).json({ error: req.t("errors.class_access_denied") });
    }

    const ids = comunicationid ? [comunicationid.toLowerCase()] : classInfo.comunications;
    const posts = inOrder(ids, await byId(Comunication, ids, {
      fields: summary === true ? '-responses' : undefined,
    }));
    if (comunicationid && !posts.length) return res.status(404).json({ error: req.t("errors.comunication_not_found") });

    // A summary never queries replies. Student detail reads apply the
    // ownership check in Mongo, before resolving any names.
    const replyIds = posts.flatMap(post => post.responses || []);
    const replies = await byId(ComunicationResponse, replyIds, { where: teacher ? {} : { user: viewer } });
    const people = await members([...posts.map(post => post.sender), ...Array.from(replies.values(), reply => reply.user)]);
    const data = posts.map(post => ({
      ...post,
      sender: people.get(String(post.sender)) || null,
      responses: inOrder(post.responses || [], replies).map(reply => ({
        ...reply,
        user: people.get(String(reply.user)) || null,
      })),
    }));

    res.json({ success: true, data: comunicationid ? data[0] : data });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.get_comunications") });
  }
});

router.post(paths.dbCreate, async (req, res) => {
  try {
    const { classid } = req.body;
    const user = req.user; // Assuming user is set by authentication middleware
    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!classid) return res.status(400).json({ error: req.t("errors.classid_required") });

    const userInfo = await UserInfo.findOne({ _id: user.userinfo_id });;
    if (!userInfo) return res.status(404).json({ error: req.t("errors.user_not_found") });

    const classInfo = await Class.findOne({ _id: classid });
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });
    if (!classInfo.teachers.some(t => t.equals(userInfo._id))) return res.status(403).json({ error: req.t("errors.comunication_create_teacher_only") });

    const { title, content, date, time, urgency, requiresConfirmation, confirmationType } = req.body;
    if (!title || !content) return res.status(400).json({ error: req.t("errors.comunication_title_and_content_required") });
    const { subjectid } = req.body;

    const newComunication = new Comunication({
      comunicationid: `com_${idGenerate()}`,
      classid,
      subjectid: subjectid || undefined,
      title,
      content,
      date: date || undefined,
      time: time || undefined,
      urgency: urgency || 'low',
      requiresConfirmation: requiresConfirmation || false,
      confirmationType: confirmationType || "accept",
      sender: userInfo._id,
      addedAt: new Date().toISOString(),
      editedAt: Date.now(),
    });
    await newComunication.save();

    // add comunication to class
    classInfo.comunications.push(newComunication._id);
    await classInfo.save();

    res.json({ success: true, data: newComunication._id });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.create_comunication") });
  }
});

router.post(paths.dbDelete, async (req, res) => {
  try {
    const { comunicationid } = req.body;
    const user = req.user; // Assuming user is set by authentication middleware
    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!comunicationid) return res.status(400).json({ error: req.t("errors.comunicationid_required") });

    const userInfo = await UserInfo.findOne({ _id: user.userinfo_id });
    if (!userInfo) return res.status(404).json({ error: req.t("errors.user_not_found") });

    const classInfo = await Class.findOne({ comunications: comunicationid });
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });
    if (!classInfo.teachers.some(t => t.equals(user.userinfo_id))) return res.status(403).json({ error: req.t("errors.comunication_delete_teacher_only") });

    // Delete comunication (replace with actual Comunication model)
    await Comunication.deleteOne({ _id: comunicationid });

    // Remove comunication from class
    classInfo.comunications = classInfo.comunications.filter(id => id !== comunicationid);
    await classInfo.save();

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.delete_comunication") });
  }
});

router.post(paths.dbUpdate, async (req, res) => {
  try {
    const user = req.user; // Assuming user is set by authentication middleware
    const { comunicationid } = req.body;
    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!comunicationid) return res.status(400).json({ error: req.t("errors.comunicationid_required") });

    const userInfo = await UserInfo.findOne({ _id: user.userinfo_id });
    if (!userInfo) return res.status(404).json({ error: req.t("errors.user_not_found") });

    const classInfo = await Class.findOne({ comunications: comunicationid });
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });
    if (!classInfo.teachers.some(t => t.equals(user.userinfo_id))) return res.status(403).json({ error: req.t("errors.comunication_update_teacher_only") });

    const comunicationInfo = await Comunication.findOne({ _id: comunicationid });
    if (!comunicationInfo) return res.status(404).json({ error: req.t("errors.comunication_not_found") });
    if (comunicationInfo.sender.toString() !== user.userinfo_id.toString()) return res.status(403).json({ error: req.t("errors.comunication_update_sender_only") });

    // Update comunication (replace with actual Comunication model)
    const { title, content, date, time, urgency, requiresConfirmation, subjectid } = req.body;

    if (title) comunicationInfo.title = title;
    if (content) comunicationInfo.content = content;
    if (date) comunicationInfo.date = date;
    if (time) comunicationInfo.time = time;
    if (urgency) comunicationInfo.urgency = urgency;
    if (requiresConfirmation !== undefined) comunicationInfo.requiresConfirmation = requiresConfirmation;
    if (subjectid !== undefined) comunicationInfo.subjectid = subjectid;
    comunicationInfo.editedAt = Date.now();

    await comunicationInfo.save();

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.update_comunication") });
  }
});

router.post('/responses' + paths.dbCreate, async (req, res) => {
  try {
    const { user } = req;
    const { comunicationid, state, message } = req.body;
    if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });
    if (!comunicationid) return res.status(400).json({ error: req.t("errors.comunicationid_required") });

    const viewer = user.userinfo_id;
    if (!await UserInfo.exists({ _id: viewer })) return res.status(404).json({ error: req.t("errors.user_not_found") });
    const classInfo = await Class.findOne({ comunications: comunicationid }).select('students teachers').lean();
    if (!classInfo) return res.status(404).json({ error: req.t("errors.class_not_found") });
    if (user.parent || classInfo.teachers.some(id => id.equals(viewer)) || !classInfo.students.some(id => id.equals(viewer))) {
      return res.status(403).json({ error: req.t("errors.class_access_denied") });
    }

    const post = await Comunication.findById(comunicationid).select('requiresConfirmation confirmationType responses');
    if (!post) return res.status(404).json({ error: req.t("errors.comunication_not_found") });
    if (!post.requiresConfirmation) return res.status(400).json({ error: req.t("errors.bad_request") });
    const writing = post.confirmationType === 'message';
    if (writing && (typeof message !== 'string' || !message.trim() || message.length > 300)) {
      return res.status(400).json({ error: req.t("errors.comunication_reply_message_required") });
    }
    if (!writing && typeof state !== 'boolean') return res.status(400).json({ error: req.t("errors.comunication_reply_state_required") });
    if (await ComunicationResponse.exists({ _id: { $in: post.responses }, user: viewer })) {
      return res.status(400).json({ error: req.t("errors.comunication_reply_already_replied") });
    }

    const reply = await ComunicationResponse.create({
      user: viewer,
      ...(writing ? { message: message.trim() } : { state }),
      addedAt: new Date().toISOString(),
      editedAt: Date.now(),
    });

    // A simultaneous reply or a changed question invalidates this snapshot.
    // Only discard the new, unlinked reply if the database confirms a conflict.
    const linked = await Comunication.updateOne({
      _id: post._id,
      requiresConfirmation: true,
      confirmationType: post.confirmationType,
      responses: post.responses,
    }, { $push: { responses: reply._id } });
    if (!linked.matchedCount) {
      await ComunicationResponse.deleteOne({ _id: reply._id, user: viewer });
      return res.status(409).json({ error: req.t("errors.request_responses.fail.reply_comunication") });
    }

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: req.t("errors.request_responses.fail.reply_comunication") });
  }
});

router.post('/responses' + paths.dbDelete, async (req, res) => {
  return res.status(400).json({ error: req.t("errors.comunication_reply_update_restricted") });
});

router.post('/responses' + paths.dbUpdate, async (req, res) => {
  return res.status(400).json({ error: req.t("errors.comunication_reply_update_restricted") });
});

module.exports = router;