import React, {useEffect, useRef, useState} from 'react';
import {DECK_SLIDE_CHANGE, type DeckSlideChangeDetail} from '../deck-events';

type AnimationSlideProps = {
    number: number;
    src: string;
};

export const AnimationSlide: React.FC<AnimationSlideProps> = ({number, src}) => {
    const video = useRef<HTMLVideoElement>(null);
    const [playing, setPlaying] = useState(false);

    const playFromStart = () => {
        if (video.current) {
            video.current.currentTime = 0;
            void video.current.play().catch(() => setPlaying(false));
        }
    };

    useEffect(() => {
        const handleSlideChange = (event: Event) => {
            const {index} = (event as CustomEvent<DeckSlideChangeDetail>).detail;
            if (index === number - 1) {
                if (video.current) {
                    video.current.currentTime = 0;
                    void video.current.play().catch(() => setPlaying(false));
                }
            } else {
                video.current?.pause();
            }
        };

        window.addEventListener(DECK_SLIDE_CHANGE, handleSlideChange);
        return () => window.removeEventListener(DECK_SLIDE_CHANGE, handleSlideChange);
    }, [number]);

    const togglePlayback = () => {
        if (video.current?.paused) {
            void video.current.play().catch(() => setPlaying(false));
        } else {
            video.current?.pause();
        }
    };

    return (
        <section className="slide slide--full-bleed slide--animation player" aria-label={`Slide ${number}`}>
            <video
                ref={video}
                src={src}
                className="player__video"
                playsInline
                muted
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
            />
            <div className="player__actions">
                <button
                    className="player__button"
                    type="button"
                    onClick={togglePlayback}
                    aria-label={playing ? 'Pause animation' : 'Play animation'}
                >
                    {playing ? 'Ⅱ  PAUSE' : '▶  PLAY'}
                </button>
                <button
                    className="player__button"
                    type="button"
                    onClick={playFromStart}
                    aria-label="Replay animation"
                >
                    ↻ REPLAY
                </button>
            </div>
        </section>
    );
};
