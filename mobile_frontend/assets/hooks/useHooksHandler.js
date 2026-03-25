import { useRef } from 'react';
import { DeviceEventEmitter } from 'react-native';

export function useScrollHandler() {
    const lastOffset = useRef(0);

    const handleScroll = (event) => {
        const currentOffset = event.nativeEvent.contentOffset.y;

        if (currentOffset <= 10) {
            DeviceEventEmitter.emit('onScrollDirection', 'up');
            lastOffset.current = 0;
            return;
        }

        const diff = currentOffset - lastOffset.current;
        if (Math.abs(diff) > 10) {
            const direction = diff > 0 ? 'up' : 'down';
            DeviceEventEmitter.emit('onScrollDirection', direction);
            lastOffset.current = currentOffset;
        }
    };

    return { handleScroll };
}