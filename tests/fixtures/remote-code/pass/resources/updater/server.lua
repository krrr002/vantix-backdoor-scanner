-- Version check: reads the answer, compares it and prints. Nothing from the answer is run.
local utils = load(LoadResourceFile(GetCurrentResourceName(), 'modules/utils.lua'))()

PerformHttpRequest('https://api.github.com/repos/example/updater/releases/latest', function(status, body)
    if status ~= 200 then return end
    local latest = json.decode(body).tag_name
    local current = GetResourceMetadata(GetCurrentResourceName(), 'version', 0)
    if latest ~= current then
        print(('A new version is available: %s (you have %s)'):format(latest, current))
    end
end, 'GET')

print(utils.round(2.6))
