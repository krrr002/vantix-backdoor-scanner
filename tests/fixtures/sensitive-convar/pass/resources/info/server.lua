-- Ordinary settings.
local slots = GetConvarInt('sv_maxclients', 32)
local locale = GetConvar('locale', 'en-US')
local name = GetConvar('sv_hostname', 'server')
print(slots, locale, name)
