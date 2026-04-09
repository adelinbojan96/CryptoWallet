import { useMemo } from 'react';
import Fuse from 'fuse.js';
import { useLivePrices } from './useLivePrices';

export function useQuickSearch(query) {
    const livePricesMap = useLivePrices('ALL');

    const searchResult = useMemo(() => {
        if (!query || query.length < 3) return [];

        const assetsArray = Object.values(livePricesMap);

        const fuse = new Fuse(assetsArray, {
            keys: ['name', 'symbol'],
            threshold: 0.3,
            distance: 100,
        });

        return fuse.search(query).map(result => result.item);
    }, [query, livePricesMap]);

    return searchResult;
}