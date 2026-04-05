import { useMemo } from 'react';

export function useAvatars() {
    const avatars = useMemo(() => [
        { id: 'avatar1', url: 'https://res.cloudinary.com/djyqp4cxl/image/upload/v1775398782/lion_et0vdt.png' },
        { id: 'avatar2', url: 'https://res.cloudinary.com/djyqp4cxl/image/upload/v1775398841/bear_lmt9mb.png' },
        { id: 'avatar3', url: 'https://res.cloudinary.com/djyqp4cxl/image/upload/v1775398841/deer_wbubwd.png' },
        { id: 'avatar4', url: 'https://res.cloudinary.com/djyqp4cxl/image/upload/v1775398841/boar_pddb0p.png' },
        { id: 'avatar5', url: 'https://res.cloudinary.com/djyqp4cxl/image/upload/v1775406793/owl_1_t3si2p.png' },
        { id: 'avatar6', url: 'https://res.cloudinary.com/djyqp4cxl/image/upload/v1775406793/fox_ldbk85.png' }
    ], []);

    return { avatars, loading: false };
}