/**
 * Centralized activity log message templates grouped by feature.
 * Update wording here so all components stay consistent from a single file.
 */
export const ActivityLogMessages = {
    auth: {
        loggedIn: (p: { actor: string }): string =>
            `${p.actor} logged in successfully.`,
        loggedOut: (p: { actor: string }): string =>
            `${p.actor} logged out  successfully.`,
        impersonateStarted: (p: { actor: string; displayName: string; email: string }): string =>
            `${p.actor} started impersonating ${p.displayName} (${p.email}).`,
        impersonateStopped: (p: { actor: string; targetLabel: string }): string =>
            `${p.actor} stopped impersonating ${p.targetLabel}.`,
    },
    tickets: {
        created: (p: { actorLogin: string; actor: string; ticketId: string }): string =>
            `${p.actorLogin} created ticket for ${p.actor} with ticketID: ${p.ticketId} successfully.`,
        updated: (p: { actorLogin: string; actor: string; ticketId: string }): string =>
            `${p.actorLogin} updated ticket for ${p.actor} with ticketID: ${p.ticketId} successfully.`,
        statusChanged: (p: { actorLogin: string; actor: string; ticketId: string; status: string }): string =>
            `${p.actorLogin} updated ticket status to [${p.status}] for ${p.actor} with ticketID: ${p.ticketId} successfully.`,
        split: (p: { actorLogin: string; actor: string; ticketId: string; newTicketId: string }): string =>
            `${p.actorLogin} split ticket for ${p.actor} with ticketID: ${p.ticketId} to create ${p.newTicketId} successfully.`,
        deleted: (p: { actorLogin: string; actor: string; ticketId: string }): string =>
            `${p.actorLogin} deleted ticket for ${p.actor} with ticketID: ${p.ticketId} successfully.`,
        noteCreated: (p: { actorLogin: string; actor: string; ticketId: string }): string =>
            `${p.actorLogin} created ticket note for ${p.actor} with ticketID: ${p.ticketId} successfully.`,
        noteUpdated: (p: { actorLogin: string; actor: string; ticketId: string }): string =>
            `${p.actorLogin} updated ticket note for ${p.actor} with ticketID: ${p.ticketId} successfully.`,
    },
    business: {
        statusChanged: (p: { action: string; nodeType: 'contact' | 'business'; bidDisplay: string; cidDisplay?: string; isProspect?: boolean }): string => {
            const contactLabel = p.isProspect ? 'prospect contact' : 'contact';
            const businessLabel = p.isProspect ? 'prospect business' : 'business';
            return p.nodeType === 'contact'
                ? `Status changed to [${p.action}] for ${contactLabel}: ${p.cidDisplay ?? ''} of ${businessLabel}: ${p.bidDisplay}`
                : `Status changed to [${p.action}] for ${businessLabel}: ${p.bidDisplay}`;
        },
        savedWithPrimaryContact: (p: { actor: string; action: string; businessDisplay: string; isProspect?: boolean }): string =>
            `${p.actor} ${p.action} ${p.isProspect ? 'prospect business' : 'business'} ${p.businessDisplay} with primary contact successfully.`,
        updated: (p: { actor: string; businessDisplay: string; isProspect?: boolean }): string =>
            `${p.actor} updated ${p.isProspect ? 'prospect business' : 'business'} ${p.businessDisplay} successfully.`,
    },
    contacts: {
        saved: (p: { actor: string; action: string; cid: string; contactName?: string; businessDisplay?: string; isProspect?: boolean }): string => {
            const contactPart = p.contactName ? `${p.contactName} (${p.cid})` : p.cid;
            const targetPart = p.businessDisplay ? `${p.businessDisplay} -> ${contactPart}` : contactPart;
            return `${p.actor} ${p.action} ${p.isProspect ? 'prospect contact' : 'contact'} ${targetPart} successfully.`;
        },
        updated: (p: { actor: string; cid: string; contactName?: string; businessDisplay?: string; isProspect?: boolean }): string => {
            const contactPart = p.contactName ? `${p.contactName} (${p.cid})` : p.cid;
            const targetPart = p.businessDisplay ? `${p.businessDisplay} -> ${contactPart}` : contactPart;
            return `${p.actor} updated ${p.isProspect ? 'prospect contact' : 'contact'} ${targetPart} successfully.`;
        },
        deleted: (p: { actor: string; contactName: string; cid: string; isProspect?: boolean }): string =>
            `${p.actor} deleted ${p.isProspect ? 'prospect contact' : 'contact'} "${p.contactName}" (${p.cid}) successfully.`,
        markedInactiveDeleted: (p: { actor: string; contactName: string; cid: string; isProspect?: boolean }): string =>
            `${p.actor} updated ${p.isProspect ? 'prospect contact' : 'contact'} "${p.contactName}" (${p.cid}) status to Inactive (Delete).`,
    },
    profile: {
        updated: (p: { actor: string }): string =>
            `${p.actor} updated profile successfully.`,
    },
    notes: {
        createdForTarget: (p: { actor: string; targetName: unknown; noteId: string; noteMessage?: string }): string =>
            `${p.actor} successfully created the note ${p.noteMessage ? `"${p.noteMessage}" (${p.noteId})` : `(${p.noteId})`} for ${p.targetName}.`,
        updatedForTarget: (p: { actor: string; targetName: unknown; noteId: string; noteMessage?: string }): string =>
            `${p.actor} successfully updated the note ${p.noteMessage ? `"${p.noteMessage}" (${p.noteId})` : `(${p.noteId})`} for ${p.targetName}.`,
        importantRemovedForTarget: (p: { actor: string; targetName: unknown; noteId: string; noteMessage?: string }): string =>
            `${p.actor} successfully removed the important flag from the note ${p.noteMessage ? `"${p.noteMessage}" (${p.noteId})` : `(${p.noteId})`} for ${p.targetName}.`,
        deletedForTarget: (p: { actor: string; targetName: unknown; noteId: string; noteMessage?: string }): string =>
            `${p.actor} successfully deleted the note ${p.noteMessage ? `"${p.noteMessage}" (${p.noteId})` : `(${p.noteId})`} for ${p.targetName}.`,
        created: (p: { actor: string; noteId: string; noteMessage?: string }): string =>
            `${p.actor} successfully created the note ${p.noteMessage ? `"${p.noteMessage}" (${p.noteId})` : p.noteId}.`,
        updated: (p: { actor: string; noteId: string; noteMessage?: string }): string =>
            `${p.actor} successfully updated the note ${p.noteMessage ? `"${p.noteMessage}" (${p.noteId})` : p.noteId}.`,
        importantRemoved: (p: { actor: string; noteId: string; noteMessage?: string }): string =>
            `${p.actor} successfully removed the important flag from the note ${p.noteMessage ? `"${p.noteMessage}" (${p.noteId})` : p.noteId}.`,
    },
    reminders: {
        created: (p: { actor: string; reminderId: string; reminderText?: string }): string =>
            `${p.actor} created reminder ${p.reminderText ? `"${p.reminderText}" (${p.reminderId})` : p.reminderId} successfully.`,
        updated: (p: { actor: string; reminderId: string; reminderText?: string }): string =>
            `${p.actor} updated reminder ${p.reminderText ? `"${p.reminderText}" (${p.reminderId})` : p.reminderId} successfully.`,
        deleted: (p: { actor: string; reminderId: string; reminderText?: string }): string =>
            `${p.actor} deleted reminder ${p.reminderText ? `"${p.reminderText}" (${p.reminderId})` : p.reminderId} successfully.`,
        closed: (p: { actor: string; reminderId: string; reminderText?: string }): string =>
            `${p.actor} closed reminder ${p.reminderText ? `"${p.reminderText}" (${p.reminderId})` : p.reminderId} successfully.`,
        createdForTarget: (p: { actor: string; targetName: unknown; reminderId: string; reminderText?: string }): string =>
            `${p.actor} created reminder ${p.reminderText ? `"${p.reminderText}" (${p.reminderId})` : `(${p.reminderId})`} for ${p.targetName} successfully.`,
        updatedForTarget: (p: { actor: string; targetName: unknown; reminderId: string; reminderText?: string }): string =>
            `${p.actor} updated reminder ${p.reminderText ? `"${p.reminderText}" (${p.reminderId})` : `(${p.reminderId})`} for ${p.targetName} successfully.`,
        deletedForTarget: (p: { actor: string; targetName: unknown; reminderId: string; reminderText?: string }): string =>
            `${p.actor} deleted reminder ${p.reminderText ? `"${p.reminderText}" (${p.reminderId})` : `(${p.reminderId})`} for ${p.targetName} successfully.`,
    },
    rms: {
        eqidUpdated: (p: { actor: string; eqidKey: string }): string =>
            `${p.actor} updated EQID record for EQID "${p.eqidKey}" successfully.`,
        eqidRelationAction: (p: { actor: string; action: string; tableLabel: string; recordIdentifier: string; eqid: string }): string =>
            `${p.actor} ${p.action} ${p.tableLabel} record ${p.recordIdentifier} for EQID ${p.eqid} successfully.`,
        mfgAction: (p: { actor: string; action: 'added' | 'updated' | 'deleted'; mfgName: string; acronym: string }): string =>
            `${p.actor} ${p.action} manufacturer "${p.mfgName}" (${p.acronym}) successfully.`,
        prodlineAction: (p: { actor: string; action: 'added' | 'updated' | 'deleted'; prodline: string; acronym: string }): string =>
            `${p.actor} ${p.action} product line "${p.prodline}" for manufacturer (${p.acronym}) successfully.`,
        mfgEqTypeAction: (p: { actor: string; action: 'added' | 'updated' | 'deleted'; eqtype: string; acronym?: string; prodline?: string }): string =>
            p.acronym
                ? `${p.actor} ${p.action} MfgEqType "${p.eqtype}" for manufacturer (${p.acronym})${p.prodline ? ` / ${p.prodline}` : ''} successfully.`
                : `${p.actor} ${p.action} MfgEqType "${p.eqtype}" successfully.`,
        mfgRelationAction: (p: { actor: string; action: 'added' | 'updated' | 'deleted'; relation: string; acronym: string }): string =>
            `${p.actor} ${p.action} manufacturer relation "${p.relation}" for manufacturer (${p.acronym}) successfully.`,
        eqidDeviceSaved: (p: { actor: string; eqid: string }): string =>
            `${p.actor} saved EQID "${p.eqid}" details successfully.`,
        shapeStylesSaved: (p: { actor: string; eqid: string }): string =>
            `${p.actor} saved shape styles for EQID "${p.eqid}" successfully.`,
    },
    faq: {
        downloaded: (p: { actor: string; fileName: string }): string =>
            `${p.actor} downloaded "${p.fileName}" to selected folder.`,
    },
} as const;
