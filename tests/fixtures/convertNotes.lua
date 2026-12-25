-- Converts a JSON array of notes into one of HTML, so that Pandoc has to start only once.
-- Usage: pandoc lua convertNotes.lua FORMAT
local notes = pandoc.json.decode(io.read('*a'), false)
for index, note in ipairs(notes) do
    notes[index] = pandoc.write(pandoc.read(note, arg[1]), 'html', { wrap_text = 'preserve' })
end
print(pandoc.json.encode(notes))
