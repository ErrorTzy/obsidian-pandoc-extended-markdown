--[[
CitationOutput.lua

Runs after --citeproc. It removes the paths of the style and of the list of sources from the
metadata, which some formats write into the file: they can have the name of the user. OPML files
get the plain content of citations and of the list, as they would have the source of the citations
and no list.
]]

--- Options of citeproc, which have done their work.
local OPTIONS = { 'csl', 'citation-style', 'bibliography', 'reference-section-title' }

--- Whether a path starts with the root of a drive, or is no path.
local function is_private(value)
    if type(value) == 'boolean' then return true end
    local path = pandoc.utils.stringify(value)
    return path:match('^[/\\]') ~= nil or path:match('^%a:[/\\]') ~= nil
end

function Meta(meta)
    for _, name in ipairs(OPTIONS) do
        local value = meta[name]
        if pandoc.utils.type(value) == 'List' then
            local kept = value:filter(function(item) return not is_private(item) end)
            meta[name] = #kept > 0 and kept or nil
        elseif value ~= nil and (name == 'reference-section-title' or is_private(value)) then
            meta[name] = nil
        end
    end
    return meta
end

if FORMAT:match('^opml') then
    function Cite(cite)
        return cite.content
    end

    function Div(div)
        if div.classes:includes('csl-bib-body') or div.classes:includes('csl-entry') then
            return div.content
        end
    end
end
