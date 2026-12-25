-- Source companion to CustomLabelList.lua and FencedDivExtendedSyntax.lua. Only
-- normalization-sensitive pieces are shielded: Markdown still parses containers,
-- bodies, and rich boundaries.
-- Tested with Pandoc 3.14.

local pandoc = require 'pandoc'
local List = require 'pandoc.List'
local support = dofile(pandoc.path.join {
    pandoc.path.directory(PANDOC_SCRIPT_FILE), 'CustomLabelSupport.lua',
})
local Annotations, TextRun = support.Annotations, support.TextRun
local map_blocks_with = support.map_blocks_with
local TOKEN_END = utf8.char(0x2063)
-- The start of every token, as `tostring()` shows it.
local SHOWN_PREFIX = '\\8288'
-- A kind of token which is text again once Pandoc has read the source.
local QUOTES = 'quotes'
local TOKEN_ZERO, TOKEN_ONE = utf8.char(0x200b), utf8.char(0x200c)

Extensions = pandoc.format.extensions('markdown')

-- Pandoc needs much longer for a format whose extensions are in a table.
local function get_format(options)
    local enabled, format = {}, 'markdown'
    for _, name in ipairs(options.extensions) do enabled[name] = true end
    for name, is_default in pairs(Extensions) do
        if (enabled[name] or false) ~= is_default then
            format = format .. (is_default and '-' or '+') .. name
        end
    end
    return format
end

local function new_protection(source, is_smart)
    -- Format characters have zero display width. Unlike long ASCII tokens,
    -- they do not move grid/simple-table cell boundaries or column widths.
    local prefix = utf8.char(0x2060)
    while source:find(prefix, 1, true) do prefix = prefix .. utf8.char(0x2060) end
    local tokens, by_value = {}, {}
    local function token(kind, raw, padded, literal)
        local number, bits = #tokens + 1, {}
        repeat
            bits[#bits + 1] = number % 2 == 0 and TOKEN_ZERO or TOKEN_ONE
            number = math.floor(number / 2)
        until number == 0
        local value = prefix .. table.concat(bits) .. TOKEN_END
        local width = padded and #(literal or raw) or 0
        local left = width >= 2 and ' ' or ''
        local right = string.rep(' ', width - #left)
        local entry = { value = value, kind = kind, raw = raw, left = left, right = right, literal = literal }
        tokens[#tokens + 1], by_value[value] = entry, entry
        return left .. value .. right
    end
    return {
        prefix = prefix, tokens = tokens, by_value = by_value, token = token,
        is_smart = is_smart, quote_tokens = {},
    }
end

-- --preserve-tabs is required to receive original tabs from Pandoc. Expand
-- ordinary tabs ourselves at their original columns, before tokens change
-- lengths, so indentation, code, and trailing-space breaks retain Markdown's
-- usual behavior. Label tokens keep both exact and ordinary expanded forms.
local function expand_tabs(text, column, tab_stop)
    local result = {}
    for _, codepoint in utf8.codes(text) do
        if codepoint == 9 then
            local width = tab_stop - column % tab_stop
            result[#result + 1] = string.rep(' ', width)
            column = column + width
        else
            result[#result + 1] = utf8.char(codepoint)
            column = (codepoint == 10 or codepoint == 13) and 0 or column + 1
        end
    end
    return table.concat(result), column
end

-- With `smart`, Pandoc makes curly quotes of the primes in labels, and quotes the text between them.
local function protect_quotes(text, protection)
    if not protection.is_smart then return text end
    local quote_tokens = protection.quote_tokens
    return (text:gsub('[\'"]+', function(quotes)
        quote_tokens[quotes] = quote_tokens[quotes] or protection.token(QUOTES, quotes, true)
        return quote_tokens[quotes]
    end))
end

local function protect_label(label, protection, column, tab_stop)
    local cursor, result = 1, {}
    while true do
        local first, last = label:find('[ \t]+', cursor)
        if not first then break end
        local prefix = label:sub(cursor, first - 1)
        local expanded
        expanded, column = expand_tabs(prefix, column, tab_stop)
        local space = label:sub(first, last)
        expanded, column = expand_tabs(space, column, tab_stop)
        result[#result + 1] = protect_quotes(prefix, protection) .. (space == ' ' and space
            or protection.token(Annotations.WHITESPACE, space, true, expanded))
        cursor = last + 1
    end
    result[#result + 1] = protect_quotes(label:sub(cursor), protection)
    return table.concat(result)
end

local function protect_source(source, protection, tab_stop)
    local cursor, column, result = 1, 0, {}
    while true do
        local first, last, slashes, label, space = source:find('(\\*){::([^}\r\n]+)}([ \t]*)', cursor)
        if not first then break end
        local prefix
        prefix, column = expand_tabs(source:sub(cursor, first - 1), column, tab_stop)
        result[#result + 1] = prefix
        local raw_marker = slashes .. '{::' .. label .. '}'
        local expanded, label_column = expand_tabs(slashes .. '{::', column, tab_stop)
        local opening = '{'
        if #slashes % 2 == 1 then
            slashes = slashes:sub(1, -2)
            -- Keep the original escaped brace's display width for tables.
            opening = protection.token(Annotations.ESCAPED_OPENING, '') .. '\\{'
        end
        label = protect_label(label, protection, label_column, tab_stop)
        expanded, column = expand_tabs(raw_marker, column, tab_stop)
        space, column = expand_tabs(space, column, tab_stop)
        -- Do not consume the spaces: two trailing spaces still mean LineBreak.
        local separator = space ~= '' and protection.token(Annotations.SEPARATOR, '') or ''
        result[#result + 1] = slashes .. opening .. '::' .. label .. '}' .. separator .. space
        cursor = last + 1
    end
    result[#result + 1] = expand_tabs(source:sub(cursor), column, tab_stop)
    return table.concat(result)
end

local function restore_text(text, protection, uri)
    if type(text) ~= 'string' then return text end
    -- Looking for each token takes long, and most texts have none.
    if not text:find(protection.prefix, 1, true) then return text end
    for _, token in ipairs(protection.tokens) do
        local pattern = token.left .. token.value .. token.right
        local literal = token.literal or token.raw
        if uri then
            -- Destinations percent-encode spaces but retain Unicode characters.
            pattern = token.left:gsub(' ', '%%%%20') .. token.value
                .. token.right:gsub(' ', '%%%%20')
            literal = literal:gsub('[^A-Za-z0-9._~%-]', function(char)
                return string.format('%%%02X', string.byte(char))
            end)
        end
        text = text:gsub(pattern, function() return literal end)
    end
    return text
end

-- Restore opaque strings (code, math, raw nodes, URLs, attributes, metadata
-- strings) as well as identifiers. Str nodes are decoded separately below so
-- escaped openings and separators can remain syntax barriers/information.
local function restore_fields(value, protection)
    if type(value) == 'string' then return restore_text(value, protection) end
    if type(value) ~= 'table' then return value end
    if value.t == 'Str' then return value end
    local result = setmetatable({}, getmetatable(value))
    for key, child in pairs(value) do
        result[restore_text(key, protection)] = restore_fields(child, protection)
    end
    if value.t == 'Link' or value.t == 'Image' then
        result.c[3][1] = restore_text(value.c[3][1], protection, true)
    end
    return result
end

local function decode_run(run, protection)
    local text, result, cursor = TextRun.prefix(run), List{}, 1
    while true do
        local first, last = text:find(protection.prefix .. '.-' .. TOKEN_END, cursor)
        if not first then break end
        local token = protection.by_value[text:sub(first, last)]
        -- Markdown collapses each padding run into one Space inline.
        first = first - (token.left ~= '' and 1 or 0)
        last = last + (token.right ~= '' and 1 or 0)
        if token.kind == Annotations.ESCAPED_OPENING then last = last + 1 end
        result:extend(TextRun.slice(run, cursor, first - 1))
        result:insert(token.kind == QUOTES and pandoc.Str(token.raw)
            or Annotations.create(token.kind, token.raw))
        cursor = last + 1
    end
    result:extend(TextRun.slice(run, cursor, math.huge))
    return result
end

local function decode_inlines(inlines, protection)
    return TextRun.map(inlines, function(run) return decode_run(run, protection) end, TextRun.plain_text)
end

-- The filter with the syntax of fenced divs can be missing beside this reader.
local function load_fenced_div_syntax()
    local path = pandoc.path.join {
        pandoc.path.directory(PANDOC_SCRIPT_FILE), 'FencedDivExtendedSyntax.lua',
    }
    local found, syntax = pcall(dofile, path)
    return found and syntax.read_readable_opening or nil
end

local FENCE_CONTAINERS = List{
    '^%s+', '^>', '^[-*+]%s', '^%(?[%w#@_-]+[.)]%s', '^[:~]%s', '^%[%^[^%]]+%]:%s',
}

-- Get the start of the text in a line, after the markers of the blocks around it.
local function find_line_content(line)
    local start, previous = 1, 0
    while start ~= previous do
        previous = start
        for _, pattern in ipairs(FENCE_CONTAINERS) do
            local _, last = line:sub(start):find(pattern)
            start = start + (last or 0)
        end
    end
    return start
end

local function is_native_opening(attributes)
    return attributes:find('^{[^{}]*}[%s:]*$') or attributes:find('^[^%s{}]+[%s:]*$')
end

-- Pandoc knows a fence with one word, so lines such as `::: Theorem #thm` get a name instead
-- of their attributes.
local function name_openings(source, name, openings, read_opening)
    return ('\n' .. source):gsub('(\n)([^\r\n]*)', function(newline, line)
        local start = find_line_content(line)
        local fence, attributes = line:match('^(:::+)[ \t]+(%S.*)$', start)
        local opening = fence and not is_native_opening(attributes) and
            read_opening(fence .. ' ' .. attributes)
        if not opening then return nil end
        openings:insert({ line = line, text = line:sub(start + #fence), attributes = opening })
        return newline .. line:sub(1, start - 1) .. fence .. ' ' .. name .. #openings
    end):sub(2)
end

-- Read shorthand openings as the fences of any other div, unless they are text or code where
-- they are. Code gets its lines back, but Pandoc has to read text again as it was.
local function read_with_fences(sources, options, read)
    local text = tostring(sources)
    local read_opening = text:find(':::', 1, true) and load_fenced_div_syntax()
    if not read_opening then return read(sources) end

    local name, openings = 'pem-fenced-div-', List{}
    while text:find(name, 1, true) do name = name .. '-' end
    local format = get_format(options)
    local named = sources:map(function(source)
        return { name = source.name, text = name_openings(source.text, name, openings,
            function(line) return read_opening(line, format) end) }
    end)

    local name_pattern = name:gsub('%-', '%%-') .. '(%d+)'
    while true do
        local is_read, has_text = {}, false
        local doc = read(pandoc.types.Sources(named)):walk {
            Div = function(div)
                local index = tonumber(div.classes[1] and div.classes[1]:match('^' .. name_pattern .. '$'))
                if not index then return nil end
                is_read[index] = true
                local attributes = openings[index].attributes
                return pandoc.Div(div.content,
                    pandoc.Attr(attributes.id, attributes.classes, attributes.key_values))
            end,
            CodeBlock = function(code)
                if not code.text:find(name, 1, true) then return nil end
                code.text = code.text:gsub(' ' .. name_pattern, function(index)
                    local text = openings[tonumber(index)].text
                    -- The width of a tab depends on its column.
                    if text:find('\t', 1, true) then return nil end
                    is_read[tonumber(index)] = true
                    return text
                end)
                return code
            end,
        }
        for _, source in ipairs(named) do
            source.text = source.text:gsub('[^\r\n]*' .. name_pattern, function(index)
                if is_read[tonumber(index)] then return nil end
                has_text = true
                return openings[tonumber(index)].line
            end)
        end
        if not has_text then return doc end
    end
end

-- The space around the content of a table cell belongs to the table, so a marker alone on a
-- line of a cell is a reference.
local function remove_cell_padding(doc)
    local function is_separator(inline)
        return inline and Annotations.kind(inline) == Annotations.SEPARATOR
    end
    local function strip(inlines)
        return inlines:filter(function(inline, index)
            local next_inline = inlines[index + 1]
            local ends_line = not next_inline or next_inline.t == 'SoftBreak' or next_inline.t == 'LineBreak'
            return not (ends_line and is_separator(inline))
        end)
    end
    return doc:walk { Table = function(element)
        local rows = List{}
        rows:extend(element.head.rows)
        for _, body in ipairs(element.bodies) do
            rows:extend(body.head)
            rows:extend(body.body)
        end
        rows:extend(element.foot.rows)
        for _, row in ipairs(rows) do
            for _, cell in ipairs(row.cells) do
                cell.contents = pandoc.Blocks(cell.contents):walk { Inlines = strip }
            end
        end
        return element
    end }
end

local function read_with_labels(sources, options)
    local protection = new_protection(tostring(sources), List.includes(options.extensions, 'smart'))
    local protected = sources:map(function(source)
        return { name = source.name, text = protect_source(source.text, protection, options.tab_stop) }
    end)
    local doc = pandoc.read(pandoc.types.Sources(protected), get_format(options), options)
    if #protection.tokens == 0 then return doc end

    local function restore(part)
        local json = pandoc.json.decode(pandoc.write(part, 'json'), false)
        part = pandoc.read(pandoc.json.encode(restore_fields(json, protection)), 'json')
        return remove_cell_padding(part:walk {
            Inlines = function(inlines) return decode_inlines(inlines, protection) end,
        })
    end
    local blocks = map_blocks_with(SHOWN_PREFIX, doc.blocks, function(run)
        return restore(pandoc.Pandoc(run)).blocks
    end)
    return pandoc.Pandoc(blocks, restore(pandoc.Pandoc({}, doc.meta)).meta)
end

function Reader(sources, options)
    return read_with_fences(sources, options, function(named)
        return read_with_labels(named, options)
    end)
end
