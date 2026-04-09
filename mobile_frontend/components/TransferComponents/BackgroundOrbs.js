import React, { useEffect, useRef, useState, useCallback } from 'react';
import { View, Animated, StyleSheet, Dimensions, Easing } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';

const { width } = Dimensions.get('window');
const HEIGHT_CONSTRAINT = 550;

const CoinOrb = ({ size, lifetime, getUniqueImage }) => {
    const animX = useRef(new Animated.Value(0)).current;
    const animY = useRef(new Animated.Value(0)).current;
    const animOpacity = useRef(new Animated.Value(0)).current;

    const [currentImage, setCurrentImage] = useState(null);
    const currentImageRef = useRef(null);
    const isFocused = useIsFocused();
    const isAnimating = useRef(false);

    useEffect(() => {
        let isActive = true;

        const spawnOrb = () => {
            if (!isActive || !isFocused) {
                isAnimating.current = false;
                return;
            }

            isAnimating.current = true;
            const newImg = getUniqueImage(currentImageRef.current);
            currentImageRef.current = newImg;
            setCurrentImage(newImg);

            animX.setValue((Math.random() * width) - (size / 2));
            animY.setValue((Math.random() * HEIGHT_CONSTRAINT) - (size / 2));
            animOpacity.setValue(0);

            const targetX = (Math.random() * width) - (size / 2);
            const targetY = (Math.random() * HEIGHT_CONSTRAINT) - (size / 2);

            Animated.parallel([
                Animated.timing(animX, {
                    toValue: targetX,
                    duration: lifetime,
                    easing: Easing.linear,
                    useNativeDriver: true,
                }),
                Animated.timing(animY, {
                    toValue: targetY,
                    duration: lifetime,
                    easing: Easing.linear,
                    useNativeDriver: true,
                }),
                Animated.sequence([
                    Animated.timing(animOpacity, { toValue: 0.35, duration: 2500, useNativeDriver: true }),
                    Animated.delay(Math.max(0, lifetime - 5000)),
                    Animated.timing(animOpacity, { toValue: 0, duration: 2500, useNativeDriver: true }),
                ])
            ]).start(({ finished }) => {
                if (finished && isActive) {
                    spawnOrb();
                } else {
                    isAnimating.current = false;
                }
            });
        };

        if (isFocused && !isAnimating.current) {
            spawnOrb();
        }

        return () => {
            isActive = false;
            animX.stopAnimation();
            animY.stopAnimation();
            animOpacity.stopAnimation();
        };
    }, [size, lifetime, isFocused, animX, animY, animOpacity, getUniqueImage]);

    useEffect(() => {
        return () => {
            if (currentImageRef.current) {
                getUniqueImage(currentImageRef.current, true);
            }
        };
    }, [getUniqueImage]);

    if (!currentImage) return null;

    return (
        <Animated.Image
            source={{ uri: currentImage }}
            resizeMode="cover"
            style={[
                styles.orb,
                {
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    opacity: animOpacity,
                    transform: [{ translateX: animX }, { translateY: animY }],
                }
            ]}
        />
    );
};

export function BackgroundOrbs() {
    const livePricesMap = useLivePrices('ALL');

    const images = Object.values(livePricesMap)
        .map(coin => coin.image)
        .filter(Boolean);

    const imagesRef = useRef(images);
    useEffect(() => {
        imagesRef.current = images;
    }, [images]);
    const activeImagesRef = useRef(new Set());

    const getUniqueImage = useCallback((oldImage, releaseOnly = false) => {
        if (oldImage) {
            activeImagesRef.current.delete(oldImage);
        }
        if (releaseOnly) return null;

        const currentImages = imagesRef.current;
        if (currentImages.length === 0) return null;

        const available = currentImages.filter(img => !activeImagesRef.current.has(img));
        const pool = available.length > 0 ? available : currentImages;
        const randomImg = pool[Math.floor(Math.random() * pool.length)];

        if (randomImg) {
            activeImagesRef.current.add(randomImg);
        }

        return randomImg;
    }, []);

    if (images.length === 0) return null;

    return (
        <View style={styles.container} pointerEvents="none">
            <CoinOrb size={100} lifetime={16000} getUniqueImage={getUniqueImage} />
            <CoinOrb size={110} lifetime={20000} getUniqueImage={getUniqueImage} />
            <CoinOrb size={90} lifetime={14000} getUniqueImage={getUniqueImage} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        ...StyleSheet.absoluteFillObject,
        overflow: 'hidden',
        zIndex: 0,
    },
    orb: {
        position: 'absolute',
    }
});