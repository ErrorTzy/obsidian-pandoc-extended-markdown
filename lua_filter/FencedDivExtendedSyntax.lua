--[[
  Fenced div extended syntax filter for Pandoc.

  This monolithic filter handles the fenced-div export features used by the
  plugin:
  - normalizing readable shorthand such as `::: Theorem #thm key=1`
  - adding generated titles for titled/classed Div blocks
  - replacing known citations such as `@thm` with numbered reference text
]]

local pandoc = require 'pandoc'
local List = require 'pandoc.List'
local utils = require 'pandoc.utils'

local TEMP_INDEX_ATTRIBUTE = 'data-pem-crossref-index'
local FENCED_DIV_CLASS = 'pem-fenced-div'
local FENCED_DIV_TITLE_CLASS = 'pem-fenced-div-title'
local FENCED_DIV_DOCX_STYLE = 'PEM Fenced Div'
local FENCED_DIV_TITLE_DOCX_STYLE = 'PEM Fenced Div Title'
local PLACEHOLDER_DOT_TOKEN = 'PEMPLACEHOLDERDOT'
local NUMBERING_ESCAPE_CLASSES = {
    ['no-num'] = true,
    ['unnumbered'] = true,
}

local HTML_STYLE_BLOCK = [[
<style>
.pem-fenced-div {
  border-left: 2px solid #8a8f98;
  margin: 1em 0;
  padding-left: 1em;
}

.pem-fenced-div .pem-fenced-div {
  margin: 0.75em 0 0.75em 0.75em;
}

.pem-fenced-div > .pem-fenced-div-title,
.pem-fenced-div-title {
  display: block;
  font-weight: 700;
}

.pem-fenced-div > .pem-fenced-div-title {
  margin-bottom: 0.35em;
}
</style>
]]

local LATEX_STYLE_BLOCK = [[
\usepackage[most]{tcolorbox}
\newtcolorbox{PEMFencedDivBox}{
  blanker,
  breakable,
  borderline west={1.5pt}{0pt}{black!45},
  left=0.9em,
  right=0pt,
  top=0.4em,
  bottom=0.4em,
  before skip=0.8em,
  after skip=0.8em
}
]]

local function trim(value)
    return (value or ''):gsub('^%s+', ''):gsub('%s+$', '')
end

local function is_html_output()
    return FORMAT and FORMAT:match('html') ~= nil
end

local function is_latex_output()
    return FORMAT == 'latex' or FORMAT == 'beamer'
end

local function is_custom_style_output()
    return FORMAT == 'docx' or FORMAT == 'odt'
end

local function add_class(attr, class_name)
    if not attr.classes:includes(class_name) then
        attr.classes:insert(class_name)
    end
end

local function append_header_include(doc, format, text)
    local block = pandoc.RawBlock(format, text)
    local header_includes = doc.meta['header-includes']

    if not header_includes then
        doc.meta['header-includes'] = pandoc.MetaBlocks({ block })
        return
    end

    doc.meta['header-includes'] = pandoc.MetaList({
        header_includes,
        pandoc.MetaBlocks({ block }),
    })
end

local function strip_quotes(value)
    if #value < 2 then
        return value
    end

    local quote = value:sub(1, 1)
    if (quote ~= '"' and quote ~= "'") or value:sub(-1) ~= quote then
        return value
    end

    local result = ''
    local escaped = false
    for index = 2, #value - 1 do
        local char = value:sub(index, index)
        if escaped then
            if char == '&' then
                result = result .. '\\' .. char
            else
                result = result .. char
            end
            escaped = false
        elseif char == '\\' then
            escaped = true
        else
            result = result .. char
        end
    end

    return escaped and result .. '\\' or result
end

local function split_attribute_tokens(text)
    local tokens = {}
    local current = ''
    local quote = nil
    local escaped = false

    for index = 1, #text do
        local char = text:sub(index, index)

        if escaped then
            current = current .. char
            escaped = false
        elseif char == '\\' and quote then
            current = current .. char
            escaped = true
        elseif (char == '"' or char == "'") and not quote then
            quote = char
            current = current .. char
        elseif char == quote then
            quote = nil
            current = current .. char
        elseif char:match('%s') and not quote then
            if current ~= '' then
                table.insert(tokens, current)
                current = ''
            end
        else
            current = current .. char
        end
    end

    if quote or escaped then
        return nil
    end

    if current ~= '' then
        table.insert(tokens, current)
    end
    return tokens
end

local function is_attribute_key(key)
    return key:match('^[A-Za-z:][A-Za-z0-9_:%.%-]*$') ~= nil
end

local function is_readable_class(token)
    return token:match('^[^%s#={},]+$') ~= nil and token:match('^:+$') == nil
end

local function is_numbering_escape_class(class_name)
    return NUMBERING_ESCAPE_CLASSES[(class_name or ''):lower()] == true
end

local function find_first_placeholder_group(value)
    local escaped = false

    for index = 1, #value do
        local char = value:sub(index, index)
        if escaped then
            escaped = false
        elseif char == '\\' then
            escaped = true
        elseif char == '&' then
            local group_end = index
            local depth = 1
            while value:sub(group_end + 1, group_end + 1) == '.' and
                value:sub(group_end + 2, group_end + 2) == '&' do
                depth = depth + 1
                group_end = group_end + 2
            end
            return {
                start = index,
                finish = group_end,
                depth = depth,
            }
        end
    end

    return nil
end

local function is_placeholder_only_title(value)
    local placeholder_group = find_first_placeholder_group(value or '')
    return placeholder_group ~= nil and
        placeholder_group.start == 1 and
        placeholder_group.finish == #value
end

local function preserve_placeholder_dots(value)
    local result = ''
    for index = 1, #value do
        local char = value:sub(index, index)
        if char == '.' and value:sub(index - 1, index - 1) == '&' and value:sub(index + 1, index + 1) == '&' then
            result = result .. PLACEHOLDER_DOT_TOKEN
        else
            result = result .. char
        end
    end
    return result
end

-- ASCII, Latin-1, general, CJK, and fullwidth punctuation, as in the plugin.
local PUNCTUATION = {
    { 0x00, 0x2F }, { 0x3A, 0x40 }, { 0x5B, 0x60 }, { 0x7B, 0xBF }, { 0x2000, 0x206F },
    { 0x3000, 0x303F }, { 0xFF00, 0xFF0F }, { 0xFF1A, 0xFF20 }, { 0xFF3B, 0xFF40 }, { 0xFF5B, 0xFF65 },
}

local function is_punctuation(codepoint)
    for _, range in ipairs(PUNCTUATION) do
        if codepoint >= range[1] and codepoint <= range[2] then
            return true
        end
    end
    return false
end

local function replace_punctuation(text, replacement)
    local result, follows = {}, false
    for _, codepoint in utf8.codes(text) do
        local is_separator = is_punctuation(codepoint)
        if not is_separator then
            table.insert(result, utf8.char(codepoint))
        elseif not follows then
            table.insert(result, replacement)
        end
        follows = is_separator
    end
    return table.concat(result)
end

local function capitalize_words(text)
    local result, in_word = {}, false
    for _, codepoint in utf8.codes(text) do
        local char = utf8.char(codepoint)
        table.insert(result, in_word and char or pandoc.text.upper(char))
        in_word = char == "'" or not is_punctuation(codepoint)
    end
    return table.concat(result)
end

local function humanize_class_name(class_name)
    local text = preserve_placeholder_dots(class_name or '')
        :gsub('[_:%-]+', ' ')
        :gsub('%.', ' ')
        :gsub('%s+', ' ')
        :gsub(PLACEHOLDER_DOT_TOKEN, '.')
    text = trim(text)
    if text == '' then
        return ''
    end
    return capitalize_words(text)
end

local function synthesize_title_from_classes(classes)
    local title_parts = {}
    for _, class_name in ipairs(classes or {}) do
        if not is_numbering_escape_class(class_name) then
            table.insert(title_parts, humanize_class_name(class_name))
        end
    end

    if #title_parts == 0 then
        return ''
    end

    local placeholder_index = nil
    for index, part in ipairs(title_parts) do
        if find_first_placeholder_group(part) then
            placeholder_index = index
            break
        end
    end

    if not placeholder_index then
        return title_parts[1] or ''
    end

    if not is_placeholder_only_title(title_parts[placeholder_index]) then
        return title_parts[placeholder_index] or ''
    end

    local title_index = nil
    for index, part in ipairs(title_parts) do
        if not is_placeholder_only_title(part) then
            title_index = index
            break
        end
    end

    if not title_index then
        return title_parts[placeholder_index] or ''
    end

    if placeholder_index < title_index then
        return title_parts[placeholder_index] .. ' ' .. title_parts[title_index]
    end
    return title_parts[title_index] .. ' ' .. title_parts[placeholder_index]
end

local function has_title_key(key_values)
    for _, pair in ipairs(key_values or {}) do
        if pair[1] == 'title' then
            return true
        end
    end
    return false
end

local function with_synthesized_title(opening)
    if has_title_key(opening.key_values) then
        return opening
    end

    local title = synthesize_title_from_classes(opening.classes)
    if title ~= '' then
        table.insert(opening.key_values, {'title', title})
    end
    return opening
end

local function parse_key_value(token)
    local separator = token:find('=', 1, true)
    if not separator then
        return nil
    end

    local key = token:sub(1, separator - 1)
    if not is_attribute_key(key) then
        return nil
    end
    return key, strip_quotes(token:sub(separator + 1))
end

local function find_closing_brace(value, start_index)
    local quote = nil
    local escaped = false

    for index = start_index, #value do
        local char = value:sub(index, index)
        if escaped then
            escaped = false
        elseif char == '\\' and quote then
            escaped = true
        elseif (char == '"' or char == "'") and not quote then
            quote = char
        elseif char == quote then
            quote = nil
        elseif char == '}' and not quote then
            return index
        end
    end
    return nil
end

-- Reads what Pandoc knows as an opening fence.
local function parse_native_opening(text)
    local attributes = text:match('^:::+%s*(%S.*)$')
    if not attributes then
        return nil
    end

    local ok, doc = pcall(pandoc.read, '::: ' .. attributes .. '\n:::', 'markdown')
    local div = ok and #doc.blocks == 1 and doc.blocks[1]
    if not div or div.t ~= 'Div' then
        return nil
    end

    local key_values = {}
    for key, value in pairs(div.attributes) do
        table.insert(key_values, {key, value})
    end
    return { id = div.identifier, classes = div.classes, key_values = key_values }
end


-- Quotes which the reader has made typographic delimit attributes too. Both texts have the
-- same characters otherwise.
local function read_fence_line(inlines)
    local straight = pandoc.Inlines(inlines):walk({
        Quoted = function(quoted)
            local mark = quoted.quotetype == 'DoubleQuote' and '"' or "'"
            local content = List{ pandoc.Str(mark) }
            content:extend(quoted.content)
            content:insert(pandoc.Str(mark))
            return content
        end,
    })
    return {
        text = utils.stringify(straight),
        typographic = utils.stringify(inlines),
    }
end

-- Get the title at some bytes of a line, with the quotes which the reader has made of it.
local function get_line_title(line, start, finish)
    local first = utf8.len(line.text, 1, start)
    local length = utf8.len(line.text:sub(start, finish))
    local title_start = utf8.offset(line.typographic, first)
    return line.typographic:sub(title_start, utf8.offset(line.typographic, length + 1, title_start) - 1)
end

-- Pandoc takes braces without valid attributes for the name of a class, but not before a title.
local function parse_braces(text)
    local opening = parse_native_opening('::: ' .. text)
    return opening and opening.classes[1] ~= text and opening or nil
end

local function parse_braced_title_after_attributes(attributes)
    if attributes:sub(1, 1) ~= '{' then
        return nil
    end

    local closing_brace = find_closing_brace(attributes, 1)
    if not closing_brace then
        return nil
    end

    local title_start = attributes:find('%S', closing_brace + 1)
    if not title_start then
        return nil
    end

    local opening = parse_braces(attributes:sub(1, closing_brace))
    return opening, title_start, #attributes:gsub('%s+$', '')
end

local function parse_braced_title_before_attributes(attributes)
    if attributes:sub(-1) ~= '}' then
        return nil
    end

    for index = 1, #attributes do
        if attributes:sub(index, index) == '{' then
            local closing_brace = find_closing_brace(attributes, index)
            if closing_brace == #attributes then
                local title_end = #attributes:sub(1, index - 1):gsub('%s+$', '')
                if title_end == 0 then
                    return nil
                end

                local opening = parse_braces(attributes:sub(index, closing_brace))
                return opening, 1, title_end
            end
        end
    end
    return nil
end

local function parse_readable_opening(line)
    local attributes_start, attributes = line.text:match('^:::+%s+()(.+)$')
    if not attributes then
        return nil
    end

    attributes = attributes:gsub('%s+:+%s*$', '')
    if attributes == '' then
        return nil
    end

    local braced_opening, title_start, title_end = parse_braced_title_after_attributes(attributes)
    if not braced_opening then
        braced_opening, title_start, title_end = parse_braced_title_before_attributes(attributes)
    end
    if braced_opening then
        local offset = attributes_start - 1
        -- The title of the attributes comes first, like for Pandoc.
        if not has_title_key(braced_opening.key_values) then
            table.insert(braced_opening.key_values,
                {'title', get_line_title(line, offset + title_start, offset + title_end)})
        end
        return braced_opening
    end

    local tokens = split_attribute_tokens(attributes)
    if not tokens or #tokens == 0 then
        return nil
    end

    local id = ''
    local classes = {}
    local key_values = {}
    for _, token in ipairs(tokens) do
        local parsed_id = token:match('^#([^%s@,=]+)$')
        if parsed_id then
            id = parsed_id
        elseif token:find('=', 1, true) then
            local key, value = parse_key_value(token)
            if not key then
                return nil
            end
            table.insert(key_values, {key, value})
        elseif is_readable_class(token) then
            table.insert(classes, token)
        else
            return nil
        end
    end

    return with_synthesized_title({
        id = id,
        classes = classes,
        key_values = key_values,
    })
end

-- Reads a source line as an opening which Pandoc does not know, for `CustomLabelReader.lua`.
local function read_readable_opening(source, format)
    local block = pandoc.read(source, format).blocks[1]
    if not block or block.t ~= 'Para' or parse_native_opening(source) then
        return nil
    end
    return parse_readable_opening(read_fence_line(block.content))
end

local function is_readable_closing(text)
    return text:match('^:::+%s*$') ~= nil
end

local function is_atx_heading(text)
    local hashes = text:match('^(#+)')
    if not hashes or #hashes > 6 then
        return false
    end

    local next_char = text:sub(#hashes + 1, #hashes + 1)
    return next_char == '' or next_char:match('%s') ~= nil
end

local function is_thematic_break(text)
    return text:match('^(%*%s*)%*%s*%*[%*%s]*$') ~= nil or
        text:match('^(%-%s*)%-%s*%-[%-%s]*$') ~= nil or
        text:match('^(_%s*)_%s*_[_%s]*$') ~= nil
end

local function is_single_line_html_block(text)
    local tag = text:match('^<([A-Za-z][A-Za-z0-9%-]*)(%s[^>]*)?>.*</%1>$')
    if not tag then
        return false
    end

    local block_tags = {
        address = true, article = true, aside = true, base = true,
        basefont = true, blockquote = true, body = true, caption = true,
        center = true, col = true, colgroup = true, dd = true,
        details = true, dialog = true, dir = true, div = true,
        dl = true, dt = true, fieldset = true, figcaption = true,
        figure = true, footer = true, form = true, frame = true,
        frameset = true, h1 = true, h2 = true, h3 = true,
        h4 = true, h5 = true, h6 = true, head = true,
        header = true, hr = true, html = true, iframe = true,
        legend = true, li = true, link = true, main = true,
        menu = true, menuitem = true, nav = true, noframes = true,
        ol = true, optgroup = true, option = true, p = true,
        param = true, search = true, section = true, summary = true,
        table = true, tbody = true, td = true, tfoot = true,
        th = true, thead = true, title = true, tr = true,
        track = true, ul = true,
    }
    return block_tags[tag:lower()] == true
end

local function allows_readable_opening_after_line(text)
    local trimmed = trim(text or '')
    return trimmed == '' or
        is_atx_heading(trimmed) or
        is_thematic_break(trimmed) or
        is_single_line_html_block(trimmed)
end

-- Splits text into its lines. Each line has the break which ends it.
local function split_lines(inlines)
    local lines = List{ { content = List{} } }
    for _, inline in ipairs(inlines) do
        if inline.t == 'SoftBreak' or inline.t == 'LineBreak' then
            lines[#lines].ending = inline
            lines:insert({ content = List{} })
        else
            lines[#lines].content:insert(inline)
        end
    end
    return lines
end

local function join_lines(lines)
    local inlines = List{}
    for index, line in ipairs(lines) do
        inlines:extend(line.content)
        if line.ending and index < #lines then
            inlines:insert(line.ending)
        end
    end
    return inlines
end

local function is_paragraph(block)
    return block.t == 'Para' or block.t == 'Plain'
end

-- Only text can be a fence, not code or math with the same characters.
local function starts_like_fence(line)
    local first = line.content[1]
    return first and first.t == 'Str' and first.text:match('^:::') ~= nil
end

local function is_closing_line(line)
    return starts_like_fence(line) and is_readable_closing(utils.stringify(line.content))
end

-- Pandoc has read all openings itself which could be one, except on later lines of a
-- paragraph: those follow a fence which is just text for it.
local function parse_opening_line(line, is_first_line)
    if not starts_like_fence(line) then
        return nil
    end

    local fence_line = read_fence_line(line.content)
    local opening = parse_readable_opening(fence_line)
    if opening or is_first_line then
        return opening
    end
    return parse_native_opening(fence_line.text)
end

-- Calls a function with each cell of a table, in the order in which they are read.
local function each_table_cell(table_block, callback)
    local function visit(rows)
        for _, row in ipairs(rows) do
            for _, cell in ipairs(row.cells) do
                callback(cell)
            end
        end
    end

    visit(table_block.head.rows)
    for _, body in ipairs(table_block.bodies) do
        visit(body.head)
        visit(body.body)
    end
    visit(table_block.foot.rows)
end

-- Cells of most tables only have inline content, where a fence is just text.
local function has_closing_line(blocks)
    for _, block in ipairs(blocks) do
        if is_paragraph(block) and split_lines(block.content):find_if(is_closing_line) then
            return true
        end
    end
    return false
end

local normalize_readable_blocks

-- Finds the fenced divs in the items of a list. Lines after the text of the last item can close
-- a div around the list, see `normalize_readable_blocks()`.
local function normalize_items(items, is_open_around)
    local normalized, rest = List{}, nil
    for index, item in ipairs(items) do
        normalized[index], rest = normalize_readable_blocks(item, is_open_around and index == #items)
    end
    return normalized, rest
end

local function normalize_child_blocks(block, is_open_around)
    local rest = nil

    if block.t == 'BlockQuote' then
        block.content, rest = normalize_readable_blocks(block.content, is_open_around)
    elseif block.t == 'BulletList' or block.t == 'OrderedList' then
        block.content, rest = normalize_items(block.content, is_open_around)
    elseif block.t == 'DefinitionList' then
        local items = List{}
        for index, item in ipairs(block.content) do
            local definitions
            definitions, rest = normalize_items(item[2], is_open_around and index == #block.content)
            items:insert({ item[1], definitions })
        end
        block.content = items
    elseif block.t == 'Table' then
        each_table_cell(block, function(cell)
            if has_closing_line(cell.contents) then
                cell.contents = normalize_readable_blocks(cell.contents)
            end
        end)
    end

    return block, rest
end

-- Reads the blocks of one container with the fences which are text for Pandoc. Its own divs are
-- read again too, because a closing fence always closes the innermost div: Pandoc has closed
-- another one if it does not know the innermost.
local function read_container(blocks, is_open_around)
    -- The open divs, below the container itself.
    local open_divs = List{ { content = List{} } }
    -- Closing fences do not close a div of Pandoc from its inside.
    local floor = 1
    local rest = nil
    local read_blocks

    local function insert(block)
        open_divs[#open_divs].content:insert(block)
    end

    local function close_div()
        local div = open_divs:remove()
        insert(pandoc.Div(div.content, div.attr))
    end

    -- Lines at the end of a container can belong to a div around it, but not a paragraph of
    -- its own, which is indented like the container.
    local function read_lines(create_paragraph, lines, is_last, follows_text)
        local text = List{}
        local can_open = true

        local function insert_text()
            if #text > 0 then
                local create = open_divs[#open_divs].is_readable and pandoc.Para or create_paragraph
                insert(create(join_lines(text)))
                text = List{}
            end
        end

        for index, line in ipairs(lines) do
            local is_closing = is_closing_line(line)
            local opening = can_open and not is_closing and parse_opening_line(line, index == 1)
            if opening then
                insert_text()
                open_divs:insert({
                    attr = pandoc.Attr(opening.id, opening.classes, opening.key_values),
                    content = List{},
                    is_readable = true,
                })
            elseif is_closing and #open_divs > floor then
                insert_text()
                close_div()
                can_open = true
            elseif is_closing and #open_divs == 1 and is_open_around and is_last and
                (follows_text or index > 1) then
                insert_text()
                rest = lines:filter(function(_, position) return position >= index end)
                return
            else
                text:insert(line)
                can_open = can_open and allows_readable_opening_after_line(utils.stringify(line.content))
            end
        end
        insert_text()
    end

    local function read_div(div)
        local outer_floor = floor
        open_divs:insert({ attr = div.attr, content = List{} })
        floor = #open_divs
        read_blocks(div.content, false)
        floor = outer_floor
        close_div()
    end

    function read_blocks(contents, is_container)
        for index, block in ipairs(contents) do
            if is_paragraph(block) then
                read_lines(pandoc[block.t], split_lines(block.content), is_container and index == #contents)
            elseif block.t == 'Div' then
                read_div(block)
            else
                local normalized, lines = normalize_child_blocks(block, is_open_around or #open_divs > 1)
                insert(normalized)
                if lines then
                    read_lines(pandoc.Para, lines, is_container and index == #contents, true)
                end
            end
        end
    end

    read_blocks(blocks, true)
    while #open_divs > 1 do
        if open_divs[#open_divs].is_readable then
            io.stderr:write('[FencedDivExtendedSyntax] unclosed readable fenced div; ' ..
                'closing it at the end of its container\n')
        end
        close_div()
    end
    return open_divs[1].content, rest
end

-- Text which starts with a fence, as `tostring()` shows it.
local FENCE_TEXT = 'Str ":::'

local function has_text_fence(blocks)
    for _, block in ipairs(blocks) do
        if tostring(block):find(FENCE_TEXT, 1, true) then
            return true
        end
    end
    return false
end

-- Pandoc closes a div which is still open at the end of its container, and lets the closing
-- fence of a div around a list or quote follow the text in it without a blank line. Such lines
-- are returned separately if there is an open div around the blocks.
function normalize_readable_blocks(blocks, is_open_around)
    if not has_text_fence(blocks) then
        return blocks
    end
    return read_container(blocks, is_open_around or false)
end

local function title_for_div(div)
    local title = trim(div.attributes and div.attributes.title or '')
    if title ~= '' then
        return title
    end

    for _, class_name in ipairs(div.classes or {}) do
        local raw_title = class_name:match('^title=(.+)$')
        if raw_title then
            return trim(strip_quotes(raw_title))
        end
    end

    -- Pandoc reads a single word itself, which can be numbered too, as in `::: Case_&`.
    local class_title = synthesize_title_from_classes(div.classes)
    return find_first_placeholder_group(class_title) and class_title or ''
end

local function has_numbering_escape_class(div)
    for _, class_name in ipairs(div.classes or {}) do
        if is_numbering_escape_class(class_name) then
            return true
        end
    end
    return false
end

local function title_stem(title)
    local placeholder_group = find_first_placeholder_group(title or '')
    local stem = title or ''
    if placeholder_group then
        stem = stem:sub(1, placeholder_group.start - 1) .. stem:sub(placeholder_group.finish + 1)
    end
    stem = stem:gsub('\\&', '&')
    return trim(replace_punctuation(stem, ' '))
end

local function class_label_for_div(div)
    for _, class_name in ipairs(div.classes or {}) do
        if not is_numbering_escape_class(class_name) and not is_placeholder_only_title(humanize_class_name(class_name)) then
            return humanize_class_name(class_name)
        end
    end
    return ''
end

local function title_template_for_div(div)
    return title_for_div(div)
end

local function should_number_div(div)
    local title = title_template_for_div(div)
    return find_first_placeholder_group(title) ~= nil and not has_numbering_escape_class(div)
end

local function render_numbered_title(title, number_parts)
    local placeholder_group = find_first_placeholder_group(title or '')
    if not placeholder_group then
        return (title or ''):gsub('\\&', '&')
    end

    local index = 0
    local group = title:sub(placeholder_group.start, placeholder_group.finish):gsub('&', function()
        index = index + 1
        return tostring(number_parts[index] or 0)
    end)
    return (
        title:sub(1, placeholder_group.start - 1) ..
        group ..
        title:sub(placeholder_group.finish + 1)
    ):gsub('\\&', '&')
end

local function type_label_for_div(div, numbering_enabled)
    local title = title_template_for_div(div)
    if title ~= '' then
        return numbering_enabled and title_stem(title) or title:gsub('\\&', '&')
    end

    local class_label = class_label_for_div(div)
    return class_label ~= '' and class_label or 'Div'
end

local function should_render_block_title(div)
    if title_for_div(div) ~= '' then
        return true
    end

    for _, class_name in ipairs(div.classes or {}) do
        if not is_numbering_escape_class(class_name) and not is_placeholder_only_title(humanize_class_name(class_name)) then
            return true
        end
    end
    return false
end

local function type_key_for_label(label)
    local key = replace_punctuation(pandoc.text.lower(label), '-'):gsub('^-+', ''):gsub('-+$', '')
    return key == '' and 'div' or key
end

local function is_generated_title_block(block)
    return block and
        block.t == 'Div' and
        block.classes and
        block.classes:includes(FENCED_DIV_TITLE_CLASS)
end

local function title_block(reference)
    local attributes = {}
    local title_inline = pandoc.Str(reference.block_title_text)

    if is_custom_style_output() then
        attributes = {
            { 'custom-style', FENCED_DIV_TITLE_DOCX_STYLE },
        }
        title_inline = pandoc.Span(
            { title_inline },
            pandoc.Attr('', {}, {
                { 'custom-style', FENCED_DIV_TITLE_DOCX_STYLE },
            })
        )
    end

    return pandoc.Div(
        { pandoc.Plain({ pandoc.Strong({ title_inline }) }) },
        pandoc.Attr('', { FENCED_DIV_TITLE_CLASS }, attributes)
    )
end

local function register_div(div, state)
    local title_template = title_template_for_div(div)
    local numbering_enabled = should_number_div(div)
    local type_label = type_label_for_div(div, numbering_enabled)
    local type_key = type_key_for_label(type_label)
    local number_parts = {}
    local number = 0
    local reference_text = type_label

    if numbering_enabled then
        local depth = find_first_placeholder_group(title_template).depth
        local current_parts = state.counters[type_key] or {}
        for index = 1, depth - 1 do
            number_parts[index] = current_parts[index] or 1
        end
        number_parts[depth] = (current_parts[depth] or 0) + 1
        state.counters[type_key] = number_parts
        number = number_parts[#number_parts] or 0
        reference_text = render_numbered_title(title_template, number_parts)
    end

    local reference = {
        type_label = type_label,
        type_key = type_key,
        number = number,
        number_parts = number_parts,
        numbering_enabled = numbering_enabled,
        reference_text = reference_text,
        block_title_text = should_render_block_title(div) and
            reference_text or ''
    }
    table.insert(state.div_metadata, reference)

    local id = div.identifier
    if id and id ~= '' and not state.references[id] then
        state.references[id] = reference
    end
    div.attributes[TEMP_INDEX_ATTRIBUTE] = tostring(#state.div_metadata)
end

local function scan_blocks(blocks, state)
    for _, block in ipairs(blocks) do
        if block.t == 'Div' then
            if not is_generated_title_block(block) then
                register_div(block, state)
            end
            scan_blocks(block.content, state)
        elseif block.t == 'BlockQuote' then
            scan_blocks(block.content, state)
        elseif block.t == 'BulletList' or block.t == 'OrderedList' then
            for _, item in ipairs(block.content) do
                scan_blocks(item, state)
            end
        elseif block.t == 'DefinitionList' then
            for _, item in ipairs(block.content) do
                for _, definition in ipairs(item[2]) do
                    scan_blocks(definition, state)
                end
            end
        elseif block.t == 'Table' then
            each_table_cell(block, function(cell)
                scan_blocks(cell.contents, state)
            end)
        end
    end
end

-- Walks the metadata, and the blocks which have a text anywhere in them, as `tostring()` shows
-- them. Lua gets a copy of everything which it looks at, so walking all blocks takes much longer.
local function walk_with(text, doc, filter)
    local meta = pandoc.Pandoc({}, doc.meta):walk(filter).meta
    local blocks = List{}
    for _, block in ipairs(doc.blocks) do
        if tostring(block):find(text, 1, true) then
            blocks:extend(pandoc.Blocks({ block }):walk(filter))
        else
            blocks:insert(block)
        end
    end
    return pandoc.Pandoc(blocks, meta)
end

-- Footnotes are mostly at the end of the source, so their divs come after the others.
local function scan_notes(doc, state)
    return walk_with('Note [', doc, {
        Note = function(note)
            note.content = normalize_readable_blocks(note.content)
            scan_blocks(note.content, state)
            return note
        end,
    })
end

-- These follow a reference directly, as in `@thm [, p. 3]`.
local JOINED_MARKS = {}
for _, mark in ipairs({ ',', ';', ':', '.', '!', '?', '，', '；', '：', '。', '、', '！', '？', '（' }) do
    JOINED_MARKS[mark] = true
end

local function find_key(text, id, position)
    local start, finish = text:find('@' .. id, position, true)
    local braced_start, braced_finish = text:find('@{' .. id .. '}', position, true)
    if braced_start and (not start or braced_start < start) then
        return braced_start, braced_finish
    end
    return start, finish
end

-- Pandoc drops the space between a prefix and the key, so this looks for it in the source, which
-- is the content of the citation. The text before the key can also have the key, as in code.
local function has_space_before_key(source, position, text_before, id)
    local start, finish = find_key(source, id, position)
    local _, passed = find_key(text_before, id, 1)
    while passed and start do
        start, finish = find_key(source, id, finish + 1)
        _, passed = find_key(text_before, id, passed + 1)
    end
    if not start then
        return true, position
    end
    return source:sub(1, start - 1):match('%s%-?$') ~= nil, finish + 1
end

-- The brackets after a key are not shown, as in `@thm [p. 3]`, so their text needs a comma.
local function separate_locator(suffix)
    if #suffix > 0 and suffix[1].t == 'Space' then
        suffix:remove(1)
    end
    local text = pandoc.utils.stringify(suffix)
    if text ~= '' and not JOINED_MARKS[pandoc.text.sub(text, 1, 1)] then
        suffix:insert(1, pandoc.Space())
        suffix:insert(1, pandoc.Str(','))
    end
    return suffix
end

-- Shows the references of a citation with the text around them, or returns nil if it is
-- one for citeproc, because not all of its keys are ids of divs.
local function show_citation(cite_node, references)
    for _, citation in ipairs(cite_node.citations) do
        if not references[citation.id] then
            return nil
        end
    end

    local stringify = pandoc.utils.stringify
    local source, position, text_before = stringify(cite_node.content), 1, ''
    local starts_with_key = source:sub(1, 1) ~= '['
    local shown = pandoc.Inlines({})
    for index, citation in ipairs(cite_node.citations) do
        local prefix, suffix = citation.prefix, citation.suffix
        local has_space
        has_space, position =
            has_space_before_key(source, position, text_before .. stringify(prefix), citation.id)
        text_before = stringify(suffix)

        if index > 1 then
            shown:extend({ pandoc.Str(';'), pandoc.Space() })
        end
        shown:extend(prefix)
        if #prefix > 0 and has_space then
            shown:insert(pandoc.Space())
        end
        shown:insert(pandoc.Str(references[citation.id].reference_text))
        shown:extend(index == 1 and starts_with_key and separate_locator(suffix) or suffix)
    end
    return shown
end

local function citation_filter(references)
    local filter = { traverse = 'topdown' }
    filter.Cite = function(cite_node)
        local shown = show_citation(cite_node, references)
        if shown then
            -- The text around a key can have citations of its own.
            return shown:walk(filter), false
        end
        return nil
    end
    return filter
end

local function title_filter(state)
    return {
        Div = function(div_node)
            local index = tonumber(div_node.attributes[TEMP_INDEX_ATTRIBUTE] or '')
            div_node.attributes[TEMP_INDEX_ATTRIBUTE] = nil

            local reference = index and state.div_metadata[index] or nil
            if not reference then
                return nil
            end

            if reference.block_title_text ~= '' and not is_generated_title_block(div_node.content[1]) then
                div_node.content:insert(1, title_block(reference))
            end

            add_class(div_node.attr, FENCED_DIV_CLASS)

            if is_custom_style_output() then
                div_node.attributes['custom-style'] = FENCED_DIV_DOCX_STYLE
            end

            if is_latex_output() then
                local wrapped = List{ pandoc.RawBlock('latex', '\\begin{PEMFencedDivBox}') }
                for _, block in ipairs(div_node.content) do
                    wrapped:insert(block)
                end
                wrapped:insert(pandoc.RawBlock('latex', '\\end{PEMFencedDivBox}'))
                return wrapped
            end
            return div_node
        end,
    }
end

local function process_doc(doc)
    doc.blocks = normalize_readable_blocks(doc.blocks)

    local state = {
        references = {},
        div_metadata = {},
        counters = {},
    }
    scan_blocks(doc.blocks, state)
    doc = scan_notes(doc, state)
    doc = walk_with('Cite [', doc, citation_filter(state.references))
    doc = walk_with(TEMP_INDEX_ATTRIBUTE, doc, title_filter(state))

    if #state.div_metadata > 0 then
        if is_html_output() then
            append_header_include(doc, 'html', HTML_STYLE_BLOCK)
        elseif is_latex_output() then
            append_header_include(doc, 'latex', LATEX_STYLE_BLOCK)
        end
    end

    return doc
end

return {
    {
        Pandoc = process_doc,
    },
    read_readable_opening = read_readable_opening,
}
