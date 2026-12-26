const express = require('express');
const { UserData, UserInfo } = require('../models/User');
const { Invitation } = require('../models/Invitation');
const { Class } = require('../models/Class');
const { invitationGenerate } = require('../idgenerator');
const paths = require('./paths.js');

const { members, inOrder } = require('../legacyReferences');
const router = express.Router();

router.post(paths.dbGet, async (req, res) => {
    // Get Invitation info
    try {
        const user = req.user; // Assuming user is set by authentication middleware
        if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });

        const userData = await UserData.findOne({ _id: user.userdata_id, userInfo: user.userinfo_id }).select('classes').lean();
        const viewer = await UserInfo.findById(user.userinfo_id).select('role').lean();
        if (!userData || !viewer) return res.status(404).json({ error: req.t("errors.user_not_found") });

        const { code } = req.body;
        if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: req.t("errors.invitation_code_required") });

        const invitation = await Invitation.findOne({ code: code.toUpperCase() }).lean();
        if (!invitation) return res.status(404).json({ error: req.t("errors.invitation_not_found") });
        if (invitation.maxUsage != -1 && invitation.used >= invitation.maxUsage) return res.status(400).json({ error: req.t("errors.invitation_expired") });
        if (invitation.joinAs === 'teacher' && !['teacher', 'admin'].includes(viewer.role)) return res.status(403).json({ error: req.t("errors.invitation_teacher_student") });

        switch (invitation.for) {
            case "class": {
                const classInfo = await Class.findById(invitation.targetid).select('name notes teachers students').lean();
                if (!classInfo) return res.status(404).json({ error: req.t("errors.invitation_invalid") });
                const people = await members([...classInfo.teachers, invitation.author]);
                const author = people.get(String(invitation.author));
                if (!author) return res.status(404).json({ error: req.t("errors.invitation_invalid") });

                return res.json({ success: true, data: {
                    _id: classInfo._id,
                    for: invitation.for,
                    joinAs: invitation.joinAs,
                    name: classInfo.name,
                    notes: classInfo.notes,
                    teachers: inOrder(classInfo.teachers, people),
                    students: classInfo.students.length,
                    author: { name: author.name, surname: author.surname },
                } });
            }
            default:
                return res.status(500).json({ error: req.t("errors.invitation_not_supported") });
        }
    } catch {
        res.status(500).json({ error: req.t("errors.request_responses.fail.get_invitation") });
    }
});

router.post(paths.dbCreate, async (req, res) => {
    // New invitation
    try {
        const user = req.user; // Assuming user is set by authentication middleware
        if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });

        const userData = await UserData.findOne({ _id: user.userdata_id });
        if (!userData) return res.status(404).json({ error: req.t("errors.user_not_found") });

        const { maxUsage, joinAs, targetid } = req.body;
        const code = invitationGenerate();
        if (!joinAs) return res.status(400).json({ error: req.t("errors.invitation_join_as_required") });
        if (!req.body.for) return res.status(400).json({ error: req.t("errors.invitation_type_required") });
        if (!targetid) return res.status(400).json({ error: req.t("errors.invitation_target_required") });
        if (!['teacher', 'student'].includes(joinAs)) return res.status(400).json({ error: req.t("errors.bad_request") });
        if (!Number.isInteger(maxUsage) || (maxUsage < 1 && maxUsage !== -1)) return res.status(400).json({ error: req.t("errors.bad_request") });

        switch (req.body.for) {
            case "class": {
                const classInfo = await Class.findOne({ _id: targetid });
                if (!classInfo) return res.status(404).json({ error: req.t("errors.invitation_invalid") });
                if (!classInfo.teachers.some(t => t.equals(user.userinfo_id))) return res.status(403).json({ error: req.t("errors.invitation_teacher_only") });
                break;
            }
            default:
                return res.status(500).json({ error: req.t("errors.invitation_not_supported") });
        }

        const invitation = new Invitation({
            code: code,
            maxUsage: maxUsage,
            joinAs: joinAs,
            for: req.body.for,
            targetid: targetid,
            author: user.userinfo_id
        });
        await invitation.save();

        res.json({ success: true, data: code });
    } catch {
        res.status(500).json({ error: req.t("errors.request_responses.fail.create_invitation") });
    }
});

router.post(paths.dbDelete, async (req, res) => {
    // Disable invitation by setting maxUsage to 0
    try {
        const user = req.user; // Assuming user is set by authentication middleware
        if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });

        const userData = await UserData.findOne({ _id: user.userdata_id });
        if (!userData) return res.status(404).json({ error: req.t("errors.user_not_found") });

        const { code } = req.body;
        if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: req.t("errors.invitation_code_required") });

        const invitation = await Invitation.findOne({ code: code.toUpperCase() });
        if (!invitation) return res.status(404).json({ error: req.t("errors.invitation_not_found") });
        if (invitation.author != user.userinfo_id) return res.status(403).json({ error: req.t("errors.invitation_author_only") });

        invitation.maxUsage = 0;
        await invitation.save();

        res.json({ success: true });
    } catch {
        res.status(500).json({ error: req.t("errors.request_responses.fail.delete_invitation") });
    }
});

router.post(paths.dbUpdate, async (req, res) => {
    // Use invite
    try {
        const user = req.user; // Assuming user is set by authentication middleware
        if (!user) return res.status(401).json({ error: req.t("errors.not_authenticated") });

        const userData = await UserData.findOne({ _id: user.userdata_id, userInfo: user.userinfo_id }).select('classes').lean();
        const viewer = await UserInfo.findById(user.userinfo_id).select('role').lean();
        if (!userData || !viewer) return res.status(404).json({ error: req.t("errors.user_not_found") });

        const { code } = req.body;
        if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: req.t("errors.invitation_code_required") });

        const invitation = await Invitation.findOne({ code: code.toUpperCase() });
        if (!invitation) return res.status(404).json({ error: req.t("errors.invitation_not_found") });
        if (invitation.joinAs === 'teacher' && !['teacher', 'admin'].includes(viewer.role)) return res.status(403).json({ error: req.t("errors.invitation_teacher_student") });

        switch (invitation.for) {
            case "class": {
                const classInfo = await Class.findOne({ _id: invitation.targetid });
                if (!classInfo) return res.status(404).json({ error: req.t("errors.invitation_invalid") });
                if (userData.classes.some(c => c.equals(classInfo._id))) return res.status(400).json({ error: req.t("errors.invitation_already_joined") });

                const usageQuery = invitation.maxUsage === -1
                    ? { _id: invitation._id }
                    : { _id: invitation._id, used: { $lt: invitation.maxUsage } };
                const reservedInvitation = await Invitation.findOneAndUpdate(
                    usageQuery,
                    { $inc: { used: 1 } },
                    { new: true },
                );
                if (!reservedInvitation) return res.status(400).json({ error: req.t("errors.invitation_expired") });

                const membershipField = invitation.joinAs === 'teacher' ? 'teachers' : 'students';
                await Class.updateOne(
                    { _id: classInfo._id },
                    { $addToSet: { [membershipField]: user.userinfo_id } },
                );
                await UserData.updateOne(
                    { _id: userData._id },
                    { $addToSet: { classes: classInfo._id } },
                );

                break;
            }
            default:
                return res.status(500).json({ error: req.t("errors.invitation_not_supported") });
        }

        res.json({ success: true });
    } catch {
        res.status(500).json({ error: req.t("errors.request_responses.fail.use_invitation") });
    }
});

module.exports = router;
