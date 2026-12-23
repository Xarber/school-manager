const { supportedEndpoint } = require('./routes/notifications');

const phrases = {
    en: {
        soon: 'Exam booking opens soon.',
        ready: 'You can choose an exam time now.',
        waiting: 'An exam booking window is starting. We’ll let you know when you can choose.',
        reminder: 'Remember to choose an exam time.',
        opened: 'Booking is now open to the full group.',
        complete: 'Everyone in the group has chosen a time.',
        work: 'There’s a new item in your class register.',
    },
    it: {
        soon: 'Le prenotazioni per una verifica apriranno a breve.',
        ready: 'Ora puoi scegliere un orario per la verifica.',
        waiting: 'Iniziano le prenotazioni. Ti avviseremo quando potrai scegliere.',
        reminder: 'Ricorda di scegliere un orario per la verifica.',
        opened: 'Le prenotazioni sono aperte a tutto il gruppo.',
        complete: 'Tutti i partecipanti hanno scelto un orario.',
        work: 'C’è una novità nel registro della tua classe.',
    },
};

// No class, person, mark, topic, eligibility label or account identifier
// belongs on the lock screen. Opening a notice returns to the live register.
function payload(kind, locale) {
    return { title: 'School Manager', body: phrases[locale]?.[kind] || phrases.en.work, data: { screen: 'registry' } };
}

function ticketStatus(ticket) {
    if (ticket?.status === 'ok') return ticket.id ? { receipt: ticket.id } : { sent: true };
    if (ticket?.details?.error === 'DeviceNotRegistered') return { gone: true };
    return { retry: !ticket || ticket.details?.error === 'MessageRateExceeded' };
}

async function pushTransport() {
    const { Expo } = await import('expo-server-sdk');
    const expo = new Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN });
    const web = await import('web-push');
    return {
        async send(address, message) {
            if (address.type === 'expo') {
                if (!Expo.isExpoPushToken(address.token)) return { gone: true };
                const [ticket] = await expo.sendPushNotificationsAsync([{
                    ...message, to: address.token, channelId: 'school', ttl: 900,
                }]);
                return ticketStatus(ticket);
            }
            if (!supportedEndpoint(address.endpoint)) return { gone: true };
            try {
                await web.sendNotification(address, JSON.stringify(message), {
                    TTL: 900, timeout: 10000,
                    vapidDetails: {
                        subject: process.env.WEB_PUSH_SUBJECT,
                        publicKey: process.env.WEB_PUSH_PUBLIC_KEY,
                        privateKey: process.env.WEB_PUSH_PRIVATE_KEY,
                    },
                });
                return { sent: true };
            } catch (error) {
                if ([404, 410].includes(error.statusCode)) return { gone: true };
                return { retry: !error.statusCode || error.statusCode === 429 || error.statusCode >= 500 };
            }
        },
        async receipt(id) {
            const reports = await expo.getPushNotificationReceiptsAsync([id]);
            return reports[id] ? ticketStatus(reports[id]) : null;
        },
    };
}

module.exports = { pushTransport, payload, ticketStatus };
