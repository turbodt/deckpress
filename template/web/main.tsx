import React, {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import Reveal from 'reveal.js';
import {deck, Slides} from './generated';
import {DECK_SLIDE_CHANGE, type DeckSlideChangeDetail} from './deck-events';
import 'reveal.js/reveal.css';
import 'katex/dist/katex.min.css';
import './styles.css';

const App: React.FC = () => {
    useEffect(() => {
        document.title = deck.title;
    }, []);

    useEffect(() => {
        const reveal = new Reveal(document.body, {
            width: 1280,
            height: 720,
            margin: 0,
            center: false,
            controls: false,
            progress: false,
            hash: true,
            transition: 'fade',
            backgroundTransition: 'fade',
            display: 'flex',
        });

        const syncSlide = () => {
            const current = reveal.getIndices().h;
            window.dispatchEvent(
                new CustomEvent<DeckSlideChangeDetail>(DECK_SLIDE_CHANGE, {detail: {index: current}}),
            );
        };

        reveal.on('slidechanged', syncSlide);
        void reveal.initialize().then(syncSlide);
        return () => {
            reveal.off('slidechanged', syncSlide);
            void reveal.destroy();
        };
    }, []);

    return (
        <div className="slides">
            <Slides />
        </div>
    );
};

createRoot(document.body).render(<App />);
