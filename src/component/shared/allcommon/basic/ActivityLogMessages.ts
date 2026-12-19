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
        statusChanged: (p: { action: string; nodeType: 'contact' | 'business'; bidDisplay: string; cidDisplay?: string }): string =>
            p.nodeType === 'contact'
                ? `Status changed to [${p.action}] for contact: ${p.cidDisplay ?? ''} of business: ${p.bidDisplay}`
                : `Status changed to [${p.action}] for business: ${p.bidDisplay}`,
        savedWithPrimaryContact: (p: { actor: string; action: string; businessDisplay: string }): string =>
            `${p.actor} ${p.action} business ${p.businessDisplay} with primary contact successfully.`,
        updated: (p: { actor: string; businessDisplay: string }): string =>
            `${p.actor} updated business ${p.businessDisplay} successfully.`,
    },
    contacts: {
        saved: (p: { actor: string; action: string; cid: string }): string =>
            `${p.actor} ${p.action} contact ${p.cid} successfully.`,
        updated: (p: { actor: string; cid: string }): string =>
            `${p.actor} updated contact ${p.cid} successfully.`,
        markedInactiveDeleted: (p: { actor: string; contactName: string; cid: string }): string =>
            `${p.actor} updated contact "${p.contactName}" (${p.cid}) status to Inactive (Delete).`,
    },
    profile: {
        updated: (p: { actor: string }): string =>
            `${p.actor} updated profile successfully.`,
    },
    notes: {
        createdForTarget: (p: { actor: string; targetName: unknown; noteId: string }): string =>
            `${p.actor} created note for ${p.targetName} (${p.noteId}) successfully.`,
        updatedForTarget: (p: { actor: string; targetName: unknown; noteId: string }): string =>
            `${p.actor} updated note for ${p.targetName} (${p.noteId}) successfully.`,
        importantRemovedForTarget: (p: { actor: string; targetName: unknown; noteId: string }): string =>
            `${p.actor} removed important flag from note  for ${p.targetName} (${p.noteId}) successfully.`,
        deletedForTarget: (p: { actor: string; targetName: unknown; noteId: string }): string =>
            `${p.actor} deleted note for ${p.targetName} (${p.noteId}) successfully.`,
        created: (p: { actor: string; noteId: string }): string =>
            `${p.actor} created note ${p.noteId} successfully.`,
        updated: (p: { actor: string; noteId: string }): string =>
            `${p.actor} updated note ${p.noteId} successfully.`,
        importantRemoved: (p: { actor: string; noteId: string }): string =>
            `${p.actor} removed important flag from note ${p.noteId} successfully.`,
    },
    reminders: {
        created: (p: { actor: string; reminderId: string }): string =>
            `${p.actor} created reminder ${p.reminderId} successfully.`,
        updated: (p: { actor: string; reminderId: string }): string =>
            `${p.actor} updated reminder ${p.reminderId} successfully.`,
        deleted: (p: { actor: string; reminderId: string }): string =>
            `${p.actor} deleted reminder ${p.reminderId} successfully.`,
        closed: (p: { actor: string; reminderId: string }): string =>
            `${p.actor} closed reminder ${p.reminderId} successfully.`,
        createdForTarget: (p: { actor: string; targetName: unknown; reminderId: string }): string =>
            `${p.actor} created reminder for ${p.targetName} (${p.reminderId}) successfully.`,
        updatedForTarget: (p: { actor: string; targetName: unknown; reminderId: string }): string =>
            `${p.actor} updated reminder for ${p.targetName} (${p.reminderId}) successfully.`,
        deletedForTarget: (p: { actor: string; targetName: unknown; reminderId: string }): string =>
            `${p.actor} deleted reminder for ${p.targetName} (${p.reminderId}) successfully.`,
    },
    rms: {
        eqidUpdated: (p: { actor: string; eqidKey: string }): string =>
            `${p.actor} updated EQID record for EQID "${p.eqidKey}" successfully.`,
        eqidRelationAction: (p: { actor: string; action: string; tableLabel: string; recordIdentifier: string; eqid: string }): string =>
            `${p.actor} ${p.action} ${p.tableLabel} record ${p.recordIdentifier} for EQID ${p.eqid} successfully.`,
    },
    faq: {
        downloaded: (p: { actor: string; fileName: string }): string =>
            `${p.actor} downloaded "${p.fileName}" to selected folder.`,
    },
} as const;
