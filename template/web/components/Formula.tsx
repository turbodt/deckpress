import React, {useMemo} from 'react';
import katex from 'katex';

type FormulaProps = {
    tex: string;
    display?: boolean;
};

export const Formula: React.FC<FormulaProps> = ({tex, display = false}) => {
    const html = useMemo(
        () =>
            katex.renderToString(tex, {
                displayMode: display,
                throwOnError: true,
                strict: 'ignore',
            }),
        [tex, display],
    );

    return <span dangerouslySetInnerHTML={{__html: html}} />;
};
