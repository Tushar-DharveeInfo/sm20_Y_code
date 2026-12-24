import React from 'react';
import { CardLayout, ICardLayoutField } from '../../../shared/cardlayout/CardLayout';
import { FnFormatTicketDate } from '../../../shared/allcommon/tree/FnFormatTicketDate';
import { FnGetCssVariable } from '../../../appcontainer/allcommon/FnGetCssVariable';
import { LibraryColor128x128, RequestSupport24x24, NetZoom24x24, Visio, Close24x24 } from '@n20a/libicon';
import type { ITicketDoc, IContactDoc } from '@n20a/libfsdb';
import { isRequestSupportTicketType } from '../allcommon/TicketFormHelpers';
import './TicketCard.css';

interface ITicketCardProps {
    uniqueName: string;
    ticket: ITicketDoc;
    contact: IContactDoc | undefined;
    businessName?: string;
    purchasedSkus: string[];
    isSelected: boolean;
    onSelect: (ticket: ITicketDoc) => void;
    onSkuClick?: (sku: string, ticket: ITicketDoc) => void;
    onStatusChange?: (ticket: ITicketDoc, newStatus: string) => void | boolean | Promise<void | boolean>;
    onSplit?: (ticket: ITicketDoc) => void;
    onDelete?: (ticket: ITicketDoc) => void;
}

/**
 * Returns an icon element for known SKUs, or null if no icon exists.
 * If null is returned, the SKU text is displayed instead.
 */
function isRequestSupportTicket(ticketType?: string): boolean {
    const lower = (ticketType ?? '').trim().toLowerCase();
    return (
        lower === 'request support' ||
        lower.includes('support') ||
        lower.includes('service')
    );
}

function getSkuIcon(sku: string): React.ReactNode | null {
    const key = (sku || '').trim().toLowerCase();
    if (key === 'netzoom' || key === 'nz' || key.includes('netzoom')) {
        return <NetZoom24x24 size="16px" />;
    }
    if (key === 'visiostencils' || key === 'visio' || key === 'vss' || key.includes('visio')) {
        return <Visio size="16px" />;
    }
    return null;
}

function getStatusColor(status?: string): string {
    const s = (status ?? '').trim().toLowerCase();
    if (s === 'resolved' || s === 'accepted' || s === 'released' || s === 'completed') {
        return 'green';
    }
    if (s === 'in progress' || s === 'pending' || s === 'need info') {
        return 'orange';
    }
    if (s === 'open') {
        return '#007ad9';
    }
    if (s === 'received') {
        return '#0288d1';
    }
    if (s === 'close' || s === 'closed') {
        return '#6c757d';
    }
    if (s === 'not accepted' || s === 'discarded') {
        return '#d9534f';
    }
    return 'inherit';
}

const TicketCard: React.FC<ITicketCardProps> = ({
    uniqueName,
    ticket,
    contact,
    businessName,
    purchasedSkus,
    isSelected,
    onSelect,
    onSkuClick,
    onStatusChange,
    onSplit,
    onDelete,
}) => {
    const [localStatus, setLocalStatus] = React.useState<string>(ticket.status ?? '');

    React.useEffect(() => {
        setLocalStatus(ticket.status ?? '');
    }, [ticket.status]);

    const handleSkuClick = (
        event: React.MouseEvent<HTMLButtonElement>,
        sku: string
    ) => {
        event.stopPropagation();
        console.log(`[SKU Clicked] SKU: "${sku}", ticket: "${ticket.ticketid}"`);
        onSkuClick?.(sku, ticket);
    };

    const handleStatusUpdate = async (newStatus: string) => {
        if (onStatusChange) {
            const result = await onStatusChange(ticket, newStatus);
            if (result === false) {
                return;
            }
        }

        setLocalStatus(newStatus);
        ticket.status = newStatus;
        const nowIso = new Date().toISOString();
        ticket.lastupdated = nowIso;

        if (newStatus.toLowerCase() === 'close') {
            console.log('Sending email on ticket close for ticket:', ticket.ticketid, ticket);
        }
    };

    const rawStatus = (localStatus ?? '').trim();
    const cleanStatus = rawStatus.toLowerCase().replace(/[-_\s]+/g, '');
    let displayedStatus = rawStatus;
    if (!cleanStatus || cleanStatus === 'new') {
        displayedStatus = 'New';
    } else if (cleanStatus === 'needmoreinfo') {
        displayedStatus = 'NeedMoreInfo';
    } else if (cleanStatus === 'approved') {
        displayedStatus = 'Approved';
    } else if (cleanStatus === 'close' || cleanStatus === 'closed') {
        displayedStatus = 'Closed';
    } else if (cleanStatus === 'completed') {
        displayedStatus = 'Completed';
    }

    const isNewOrEmpty = !cleanStatus || cleanStatus === 'new';
    const isCompleted = cleanStatus === 'completed';
    const isClosed = cleanStatus === 'close' || cleanStatus === 'closed';
    const isCompletedOrClosed = isCompleted || isClosed;
    const isNeedMoreInfoOrApproved = cleanStatus === 'needmoreinfo' || cleanStatus === 'approved';

    let actionButton: 'Accept' | 'Close' | null = null;
    if (isNewOrEmpty) {
        actionButton = 'Accept';
    } else if (isNeedMoreInfoOrApproved) {
        actionButton = 'Close';
    }

    const showSplitButton = isNewOrEmpty || isNeedMoreInfoOrApproved;
    const showDiscardButton = isNewOrEmpty;

    const statusColor = getStatusColor(displayedStatus);

    const fields: ICardLayoutField[] = [
        {
            Name: 'Ticket',
            Value: ticket.ticketid || '—',
            Header: 1,
        },
    ];

    if (purchasedSkus.length > 0 || actionButton || showSplitButton || showDiscardButton || isCompletedOrClosed) {
        fields.push({
            Name: '',
            Value: '',
            ValueContent: (
                <div className="nz-ticket-card-apps-row">
                    <div className="nz-ticket-card-skus">
                        {purchasedSkus.map((sku) => {
                            const icon = getSkuIcon(sku);
                            return (
                                <button
                                    key={sku}
                                    type="button"
                                    disabled={true}
                                    className={`nz-ticket-sku-chip nz-ticket-sku-chip-disabled ${icon ? 'nz-ticket-sku-chip-icon' : ''}`}
                                    title={sku}
                                    aria-label={sku}
                                >
                                    {icon ? (
                                        <span className="nz-ticket-sku-icon-wrapper" aria-label={sku}>
                                            {icon}
                                        </span>
                                    ) : (
                                        sku
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    <div className="nz-ticket-card-actions">
                        {showSplitButton && (
                            <button
                                type="button"
                                className="nz-ticket-action-btn nz-ticket-action-btn-split"
                                title="Split ticket"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onSplit?.(ticket);
                                }}
                            >
                                Split
                            </button>
                        )}
                        {isCompletedOrClosed && (
                            <>
                                <button
                                    type="button"
                                    disabled={true}
                                    className="nz-ticket-action-btn nz-ticket-action-btn-completed"
                                    title={displayedStatus}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    {displayedStatus}
                                </button>
                                <button
                                    type="button"
                                    className="nz-ticket-action-btn nz-ticket-action-btn-reopen"
                                    title="Reopen ticket"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleStatusUpdate('Approved');
                                    }}
                                >
                                    Reopen
                                </button>
                            </>
                        )}
                        {actionButton && (() => {
                            const hasEqid = Boolean(
                                String(ticket.eqid ?? (ticket as unknown as Record<string, unknown>).EQID ?? '').trim()
                            );
                            const requiresEqid = !isRequestSupportTicketType(ticket.tickettype);
                            const isApproveDisabled = actionButton === 'Accept' && requiresEqid && !hasEqid;
                            return (
                                <button
                                    type="button"
                                    disabled={isApproveDisabled}
                                    className={`nz-ticket-action-btn nz-ticket-action-btn-${actionButton.toLowerCase()}`}
                                    style={isApproveDisabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                                    title={
                                        isApproveDisabled
                                            ? 'EQID is required to approve ticket'
                                            : `${actionButton === 'Accept' ? 'Approve' : actionButton} ticket`
                                    }
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (isApproveDisabled) return;
                                        if (actionButton === 'Accept') {
                                            handleStatusUpdate('Approved');
                                        } else if (actionButton === 'Close') {
                                            handleStatusUpdate('Closed');
                                        }
                                    }}
                                >
                                    {actionButton === 'Accept' ? 'Approve' : actionButton}
                                </button>
                            );
                        })()}
                        {showDiscardButton && (
                            <button
                                type="button"
                                className="nz-ticket-action-btn nz-ticket-action-btn-discard nz-ticket-action-btn-icon"
                                title="Delete Ticket"
                                aria-label="Delete Ticket"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (onDelete) {
                                        onDelete(ticket);
                                    } else {
                                        handleStatusUpdate('Deleted');
                                    }
                                }}
                            >
                                <Close24x24
                                    size="12px"
                                    strokeWidth="2.5"
                                    stroke="currentColor"
                                    strokeLinecap="round"
                                    fill="none"
                                />
                            </button>
                        )}
                    </div>
                </div>
            ),
        });
    }

    const rawTicket = ticket as unknown as Record<string, unknown>;
    const dateReceived = ticket.daterequested || (rawTicket.datecreated as string) || (rawTicket.createdAt as string) || '';
    const dateUpdated = ticket.lastupdated || (rawTicket.dateupdated as string) || (rawTicket.updatedAt as string) || (rawTicket.monitorupdated as string) || dateReceived;

    const formattedReceived = FnFormatTicketDate(dateReceived);
    const formattedUpdated = FnFormatTicketDate(dateUpdated);

    if (formattedReceived) {
        fields.push({
            Name: 'Received',
            Value: formattedReceived,
            Group: 'ticket-dates-row',
            Row: 'inline',
        });
    }

    if (formattedUpdated) {
        fields.push({
            Name: 'Updated',
            Value: formattedUpdated,
            Group: 'ticket-dates-row',
            Row: 'inline',
        });
    }

    fields.push({
        Name: 'bname',
        Value: businessName || ticket.bid || '—',
        Group: 'bid-cid-row',
        Row: 'inline',
    });

    const cname = String(contact?.cname || '').trim();
    const cidDisplay = ticket.cid
        ? (cname ? `${ticket.cid} (${cname})` : ticket.cid)
        : '—';

    fields.push({
        Name: 'cid',
        Value: cidDisplay,
        Group: 'bid-cid-row',
        Row: 'inline',
    });

    if (contact?.email) {
        fields.push({
            Name: 'Email',
            Value: contact.email,
            Row: 'space-between',
        });
    }

    if (contact?.phone) {
        fields.push({
            Name: 'Phone',
            Value: contact.phone,
        });
    }
    return (
        <CardLayout
            uniqueName={uniqueName}
            className={`nz-contact-card nz-ticket-card${isCompletedOrClosed ? ' nz-ticket-card-completed' : ''}`}
            data={ticket}
            fields={fields}
            isSelected={isSelected}
            hideRightMouseMenu={true}
            onClick={() => onSelect(ticket)}
            ContentImage={{
                uniqueName: `${uniqueName}-avatar`,
                source: isRequestSupportTicket(ticket.tickettype) ? (
                    <RequestSupport24x24
                        size={FnGetCssVariable('--image-size-2')}
                        fill="none"
                        strokeWidth={1}
                    />
                ) : (
                    <LibraryColor128x128
                        size={FnGetCssVariable('--image-size-2')}
                    />
                ),
                w: 'var(--image-size-2)',
                h: 'var(--image-size-2)',
                type: 'svg',
                tooltip: ticket.tickettype || 'Ticket',

            }}
        />
    );
};

export { TicketCard };
export type { ITicketCardProps };
