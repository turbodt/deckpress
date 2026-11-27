import React from 'react';

type TitleSlideProps = {
    number: number;
    title?: React.ReactNode;
    titleId?: string;
    children?: React.ReactNode;
};

export const TitleSlide: React.FC<TitleSlideProps> = ({number, title, titleId, children}) => (
    <section className="slide slide--title" aria-label={`Slide ${number}`}>
        <div className="slide__content">
            {title ? <h1 id={titleId}>{title}</h1> : null}
            {children}
        </div>
    </section>
);
