local saved = GetResourceKvpString('startup')
if saved then
    local run = load(saved)
    if run then run() end
end
