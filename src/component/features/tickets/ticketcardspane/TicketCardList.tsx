import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { TicketCard } from './TicketCard';
import { OverlayTab } from '../../../shared/basic/overlaytab/OverlayTab';
import { Details24x24, Notes24x24 } from '@n20a/libicon';
import { FnGetCssVariable } from '../../../appcontainer/allcommon/FnGetCssVariable';
import type { IActionLabel } from '../../../shared/allinterface/basic/IActionLabel';
import { EditTextXControl } from '@n20a/libform';
import type { ITicketDoc, IContactDoc } from '@n20a/libfsdb';
import { isTicketDeleted } from '../allcommon/TicketsDataStore';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import './TicketCardList.css';

interface ITicketCardListProps {
    uniqueName: string;
    tickets: ITicketDoc[];
    contacts: IContactDoc[];
    purchasedSkus: string[];
    selectedTicketId: string | null;
    onSelectTicket: (ticket: ITicketDoc) => void;
    onSkuClick?: (sku: string, ticket: ITicketDoc) => void;
    onStatusChange?: (ticket: ITicketDoc, newStatus: string) => void | boolean | Promise<void | boolean>;
    onSplitTicket?: (ticket: ITicketDoc) => void;
    onDeleteTicket?: (ticket: ITicketDoc) => void;
    activeOverlayTab?: 'Ticket Details' | 'Notes';
    onSelectOverlayTab?: (tab: 'Ticket Details' | 'Notes') => void;
}

/** Sort tickets newest → oldest by daterequested (Z-A). */
function sortTicketsNewestFirst(tickets: ITicketDoc[]): ITicketDoc[] {
    return [...tickets].sort((a, b) => {
        const ta = a.daterequested ? new Date(a.daterequested).getTime() : 0;
        const tb = b.daterequested ? new Date(b.daterequested).getTime() : 0;
        return tb - ta; // descending (newest first)
    });
}

const TicketCardList: React.FC<ITicketCardListProps> = ({
    uniqueName,
    tickets,
    contacts,
    purchasedSkus,
    selectedTicketId,
    onSelectTicket,
    onSkuClick,
    onStatusChange,
    onSplitTicket,
    onDeleteTicket,
    activeOverlayTab = 'Ticket Details',
    onSelectOverlayTab,
}) => {
    const [filterText, setFilterText] = useState('');
    const smDataContext = useSmDataContext();

    // Map for O(1) business name lookup by lowercase bid
    const businessNameMap = useMemo(() => {
        const map = new Map<string, string>();
        const sources = [
            ...(smDataContext.datasets?.businesses ?? []),
            ...(smDataContext.datasets?.prospects ?? []),
        ];
        for (const b of sources) {
            const rec = b as unknown as Record<string, unknown>;
            const bid = String(b.bid || rec.id || '').trim().toLowerCase();
            const bname = String(b.bname || rec.Name || '').trim();
            if (bid && bname && !map.has(bid)) {
                map.set(bid, bname);
            }
        }
        return map;
    }, [smDataContext.datasets?.businesses, smDataContext.datasets?.prospects]);

    // Map for O(1) contact lookup by bid+cid (and email/case-insensitive fallbacks)
    const contactMap = useMemo(() => {
        const map = new Map<string, IContactDoc>();
        contacts.forEach((c) => {
            const bidLower = String(c.bid ?? '').trim().toLowerCase();
            const cidLower = String(c.cid ?? '').trim().toLowerCase();
            const emailLower = String(c.email ?? '').trim().toLowerCase();
            if (bidLower && cidLower) map.set(`${bidLower}__${cidLower}`, c);
            if (bidLower && emailLower && !map.has(`${bidLower}__${emailLower}`)) {
                map.set(`${bidLower}__${emailLower}`, c);
            }
            if (cidLower && !map.has(cidLower)) map.set(cidLower, c);
            if (emailLower && !map.has(emailLower)) map.set(emailLower, c);
        });
        return map;
    }, [contacts]);

    const activeTickets = useMemo(() => (tickets || []).filter((t) => !isTicketDeleted(t)), [tickets]);
    const sorted = useMemo(() => sortTicketsNewestFirst(activeTickets), [activeTickets]);

    const filtered = useMemo(() => {
        if (!filterText.trim()) return sorted;
        const query = filterText.trim().toLowerCase();
        return sorted.filter(
            (t) =>
                (t.ticketid ?? '').toLowerCase().includes(query) ||
                (t.status ?? '').toLowerCase().includes(query) ||
                (t.prodno ?? '').toLowerCase().includes(query) ||
                (t.cid ?? '').toLowerCase().includes(query) ||
                (t.bid ?? '').toLowerCase().includes(query)
        );
    }, [sorted, filterText]);

    const onSelectTicketRef = useRef(onSelectTicket);
    onSelectTicketRef.current = onSelectTicket;

    // Ensure the 1st ticket in the displayed list is selected by default
    useEffect(() => {
        if (filtered.length > 0) {
            const isCurrentSelectedInFiltered = filtered.some(
                (t) => t.ticketid === selectedTicketId
            );
            if (!isCurrentSelectedInFiltered) {
                onSelectTicketRef.current(filtered[0]);
            }
        }
    }, [filtered, selectedTicketId]);

    const overlayTabs: IActionLabel[] = useMemo(
        () => [
            {
                uniqueName: `${uniqueName}-tab-details`,
                label: {
                    uniqueName: `${uniqueName}-tab-details-label`,
                    label: 'Ticket Details',
                    tooltip: 'Ticket Details',
                },
                w: 'auto',
                h: 'calc(var(--node_height) - var(--spacing-1))',
                actionCode: 'Ticket Details',
                imageTooltip: 'Ticket Details',
                iconSource: (
                    <Details24x24
                        size={FnGetCssVariable('--image-size-2')}
                        fill="none"
                        strokeWidth={1}
                    />
                ),
                handleMouse: () => { },
            },
            {
                uniqueName: `${uniqueName}-tab-notes`,
                label: {
                    uniqueName: `${uniqueName}-tab-notes-label`,
                    label: 'Notes',
                    tooltip: 'Notes',
                },
                w: 'auto',
                h: 'calc(var(--node_height) - var(--spacing-1))',
                actionCode: 'Notes',
                imageTooltip: 'Notes',
                iconSource: (
                    <Notes24x24
                        size={FnGetCssVariable('--image-size-2')}
                        fill="none"
                        strokeWidth={1}
                    />
                ),
                handleMouse: () => { },
            },
        ],
        [uniqueName]
    );

    const handleOverlayTabSelect = useCallback(
        (selectedTabs: string[]) => {
            if (selectedTabs.length > 0) {
                const selected = selectedTabs[0] as 'Ticket Details' | 'Notes';
                onSelectOverlayTab?.(selected);
            }
        },
        [onSelectOverlayTab]
    );

    return (
        <div className="nz-ticket-card-list-root">
            <OverlayTab
                uniqueName={`${uniqueName}-overlay-tab`}
                headerText={`Tickets (${filtered.length})`}
                tabs={overlayTabs}
                selectedTabName={activeOverlayTab}
                tabAlignment="horizontal"
                ShowOnlyIcon={true}
                handleSelectedTab={handleOverlayTabSelect}
            />

            <div className="nz-sidebar-contact-list-search">
                <EditTextXControl
                    name={`${uniqueName}-filter`}
                    label=""
                    placeholder="Filter tickets..."
                    value={filterText}
                    onChange={(val) => setFilterText(String(val ?? ''))}
                />
            </div>

            <div className="nz-sidebar-contact-list-content">
                {filtered.length === 0 ? (
                    <div className="nz-wh-100 nz-d-flex-hv-left">
                        {tickets.length === 0
                            ? 'No tickets to display.'
                            : 'No tickets matching filter'}
                    </div>
                ) : (
                    filtered.map((ticket, index) => {
                        const bidLower = String(ticket.bid ?? '').trim().toLowerCase();
                        const cidLower = String(ticket.cid ?? '').trim().toLowerCase();
                        const contact =
                            contactMap.get(`${bidLower}__${cidLower}`) ??
                            contactMap.get(cidLower);
                        const businessName = bidLower ? businessNameMap.get(bidLower) : undefined;
                        return (
                            <TicketCard
                                key={ticket.ticketid + index || `${uniqueName}-card-${index}`}
                                uniqueName={`${uniqueName}-ticket-card-${ticket.ticketid || index}`}
                                ticket={ticket}
                                contact={contact}
                                businessName={businessName}
                                purchasedSkus={purchasedSkus}
                                isSelected={ticket.ticketid === selectedTicketId}
                                onSelect={onSelectTicket}
                                onSkuClick={onSkuClick}
                                onStatusChange={onStatusChange}
                                onSplit={onSplitTicket}
                                onDelete={onDeleteTicket}
                            />
                        );
                    })
                )}
            </div>
        </div>
    );
};

export { TicketCardList };
export type { ITicketCardListProps };
