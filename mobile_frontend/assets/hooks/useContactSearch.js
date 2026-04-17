import { useState, useMemo } from 'react';

export function useContactSearch(contacts) {
    const [searchQuery, setSearchQuery] = useState('');

    const filteredContacts = useMemo(() => {
        if (!searchQuery.trim()) return [];
        const query = searchQuery.toLowerCase().trim();
        return contacts.filter(c => 
            c.name.toLowerCase().includes(query) || 
            c.address.toLowerCase().includes(query)
        );
    }, [contacts, searchQuery]);

    return { searchQuery, setSearchQuery, filteredContacts };
}