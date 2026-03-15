'use client';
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
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState('00:00');
    const [duration, setDuration] = useState('00:00');

    useEffect(() => {
        const mount = async () => {
            await import('./html/opus-audio');
            await customElements.whenDefined('opus-audio');
            const audioEl = audioRef.current;
            if (!audioEl) return;

            // Đồng bộ thời gian khi phát
            audioEl.addEventListener('timeupdate', () => {
                setCurrentTime(formatTime(audioEl.currentTime));
            });

            // Lấy duration khi metadata sẵn sàng
            audioEl.addEventListener('loadedmetadata', () => {
                setDuration(formatTime(audioEl.duration));
            });

            // Đồng bộ trạng thái phát
            audioEl.addEventListener('play', () => setIsPlaying(true));
            audioEl.addEventListener('pause', () => setIsPlaying(false));
            audioEl.addEventListener('ended', () => {
                setIsPlaying(false);
                setCurrentTime(formatTime(audioEl.duration));
            });
        }
        mount();
    }, []);

    const isSupportedOpus = useMemo(() => {
        if (typeof window === 'undefined') return false;
        const testAudio = new Audio();
        return testAudio.canPlayType('audio/ogg; codecs=opus') !== '';
    }, []);

    const handlePlay_click = async () => {
        if (!audioRef.current) return;
        if (isPlaying) {
            audioRef.current.pause();
        } else {
            await audioRef.current.play();
        }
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