'use client';
import 'client-only';
import { useEffect, useMemo, useRef, useState } from 'react';
import type OpusAudioElement from './html/opus-audio';

function formatTime(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
    const totalSeconds = Math.floor(seconds);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function AudioPlayer() {
    const audioRef = useRef<OpusAudioElement>(null);
    // const [isElementReady, setIsElementReady] = useState(false);

    useEffect(() => {
        const mount = async () => {
            await import ('./html/opus-audio');
            await customElements.whenDefined('opus-audio');
            const audioEl = audioRef.current;
            if (!audioEl) return;
        }
        mount();
    }, []);
    const isSupportedOpus = useMemo(() => {
        if (typeof window === 'undefined') return false;
        const testAudio = new Audio();
        console.log("Hỗ trợ Opus native:", testAudio.canPlayType('audio/ogg; codecs=opus'));
        // return testAudio.canPlayType('audio/ogg; codecs=opus') !== '';
        return false;
    }, []);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState('00:00');
    const [duration, setDuration] = useState('00:00');
    const handlePlay_click = async () => {
        if (!audioRef.current) return;
        console.log('Audio element:', typeof audioRef.current.play);
        if (isPlaying) {
            audioRef.current.pause();
        } else {
            await audioRef.current.play();
        }
        setIsPlaying(prev => !prev);
    };
    return (
        <div className="opus-player">
            <div>
                <button onClick={handlePlay_click} >
                    {isPlaying ? 'Đang phát...' : 'Phát'}
                </button>
            </div>
            <p>Hỗ trợ Opus native: {isSupportedOpus ? 'Có' : 'Không'}</p>
            <p> {currentTime} | {duration}</p>
            <opus-audio ref={audioRef} src="https://private-cdns.maiquyen.name.vn/audio/test.opus" controls /> {/* ignore: ts(2339) */}
        </div>
    );
}