import { useBusinessTickets } from '@n20a/libfsdb'
import { YesNoForm } from '@n20a/libform'

function CreateTicketComponent({ ticketId }: { ticketId: string }) {
    const { loading, error, createTicket } = useBusinessTickets('');
    const handleCreateTicket = (id: string) => {
        createTicket(id, {});
    }
    return (
        <div>
            {!loading && !error && (
                <YesNoForm
                    title="Create Ticket"
                    message="Are you sure you want to create this ticket?"
                    buttonLabels={['Yes', 'No']}
                    onButtonClick={(label, index) => {
                        if (label === 'Yes') {
                            handleCreateTicket(ticketId);
                        }
                    }}
                />
            )}

            {loading && <p>Loading...</p>}
            {error && <p>Error: {error}</p>}
        </div>
    )
}

function UpdateTicketComponent({ ticketId }: { ticketId: string }) {
    const { loading, error, updateTicket } = useBusinessTickets('');
    const handleUpdateTicket = (id: string) => {
        updateTicket(id, {});
    }
    return (
        <div>
            {!loading && !error && (
                <YesNoForm
                    title="Update Ticket"
                    message="Are you sure you want to update this ticket?"
                    buttonLabels={['Yes', 'No']}
                    onButtonClick={(label, index) => {
                        if (label === 'Yes') {
                            handleUpdateTicket(ticketId);
                        }
                    }}
                />
            )}

            {loading && <p>Loading...</p>}
            {error && <p>Error: {error}</p>}
        </div>
    )
}

export { CreateTicketComponent, UpdateTicketComponent }
