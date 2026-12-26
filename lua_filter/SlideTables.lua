-- PowerPoint slides: starts a new slide between a table and a code block with several lines.
-- Pandoc reserves the space of one paragraph for the code, so that it would cover the table.

local function is_long_code(block)
    return block.t == 'CodeBlock' and block.text:find('\n') ~= nil
end

function Pandoc(doc)
    local slide_level = PANDOC_WRITER_OPTIONS and PANDOC_WRITER_OPTIONS.slide_level
    local blocks = pandoc.List {}
    local has_code, has_table = false, false
    for _, block in ipairs(doc.blocks) do
        local starts_slide = block.t == 'HorizontalRule' or
            (block.t == 'Header' and (not slide_level or block.level <= slide_level))
        local is_code, is_table = is_long_code(block), block.t == 'Table'
        if starts_slide then
            has_code, has_table = false, false
        elseif (is_table and has_code) or (is_code and has_table) then
            blocks:insert(pandoc.HorizontalRule())
            has_code, has_table = false, false
        end
        has_code = has_code or is_code
        has_table = has_table or is_table
        blocks:insert(block)
    end
    doc.blocks = blocks
    return doc
end
