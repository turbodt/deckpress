-- Converts Deckpress callouts into Beamer blocks. The web generator reads
-- callout classes and titles directly from the Pandoc AST.

local function has_class(el, name)
    for _, class in ipairs(el.classes) do
        if class == name then
            return true
        end
    end
    return false
end

local function callout_kind(el)
    for _, class in ipairs(el.classes) do
        local kind = class:match('^callout%-([a-z0-9_%-]+)$')
        if kind then
            return kind
        end
    end
    return 'note'
end

local function escape_latex(text)
    local replacements = {
        ['\\'] = '\\textbackslash{}',
        ['{'] = '\\{',
        ['}'] = '\\}',
        ['%'] = '\\%',
        ['&'] = '\\&',
        ['#'] = '\\#',
        ['_'] = '\\_',
        ['^'] = '\\^{}',
        ['~'] = '\\~{}',
    }
    return (text:gsub('[\\{}%%&%#_%^~]', replacements))
end

local animation_image = os.getenv('SLIDES_ANIMATION_IMAGE') or ''
local animation_url = os.getenv('SLIDES_URL') or ''

function Div(el)
    if not has_class(el, 'callout') then
        return nil
    end

    local kind = callout_kind(el)
    local title = el.attributes.title or ''

    if FORMAT:match('beamer') then
        if has_class(el, 'callout-animation') then
            if animation_image == '' then
                error('Animation slide has no PDF frame')
            end
            local blocks = {
                pandoc.RawBlock('latex', '\\begin{center}'),
                pandoc.RawBlock(
                    'latex',
                    '\\includegraphics[width=0.78\\textwidth]{\\detokenize{' .. animation_image .. '}}'
                ),
                pandoc.RawBlock('latex', '\\end{center}'),
            }
            for _, block in ipairs(el.content) do
                table.insert(blocks, block)
            end
            if animation_url ~= '' then
                table.insert(
                    blocks,
                    pandoc.RawBlock(
                        'latex',
                        '\\begin{center}\\href{\\detokenize{' .. animation_url .. '}}{\\underline{Watch the animation in your browser}}\\end{center}'
                    )
                )
            end
            return blocks
        end

        local environment = 'block'
        if kind == 'example' then
            environment = 'exampleblock'
        elseif kind == 'alert' or kind == 'warning' or kind == 'danger' or kind == 'caution' then
            environment = 'alertblock'
        end

        -- LaTeX checks for the project-defined environment at compile time.
        local custom = 'deckpress-' .. kind
        local argument = '{' .. escape_latex(title) .. '}'
        local name = '\\DeckpressCalloutEnvironment'
        local opening = '\\begingroup\\ifcsname ' .. custom .. '\\endcsname'
            .. '\\def' .. name .. '{' .. custom .. '}'
            .. '\\else\\def' .. name .. '{' .. environment .. '}\\fi'
            .. '\\begin{' .. name .. '}' .. argument
        local closing = '\\end{' .. name .. '}\\endgroup'

        local blocks = {pandoc.RawBlock('latex', opening)}
        for _, block in ipairs(el.content) do
            table.insert(blocks, block)
        end
        table.insert(blocks, pandoc.RawBlock('latex', closing))
        return blocks
    end

    return nil
end
