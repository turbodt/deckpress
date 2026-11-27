import React from 'react';

type OutlineSlideProps = {
    number: number;
    title?: React.ReactNode;
    titleId?: string;
    footer?: string;
    children?: React.ReactNode;
};

export const OutlineSlide: React.FC<OutlineSlideProps> = ({number, title, titleId, footer, children}) => (
    <section className="slide slide--outline" aria-label={`Slide ${number}`}>
        <div className="slide__content">
            {title ? <h1 id={titleId}>{title}</h1> : null}
            {children}
        </div>
        {footer ? (
            <footer className="slide__footer">
                <span>{footer}</span>
                <span>→ NEXT</span>
            </footer>
        ) : null}
    </section>
);
