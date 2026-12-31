-- The panel's side of the conversation. It decides nothing: it shows what the server sends
-- and passes on what the panel asks for. The server checks every request by itself.
local open = false
local waiting = {}
local lastId = 0

local function show(visible)
    open = visible
    SetNuiFocus(visible, visible)
    SendNUIMessage({ type = visible and 'show' or 'hide' })
end

RegisterNetEvent('vantix-backdoor-scanner:open', function()
    show(true)
end)

RegisterNetEvent('vantix-backdoor-scanner:push', function(kind, data)
    if open then
        SendNUIMessage({ type = 'push', kind = kind, data = data })
    end
end)

RegisterNetEvent('vantix-backdoor-scanner:reply', function(id, reply)
    local answer = waiting[id]
    if answer then
        waiting[id] = nil
        answer(reply)
    end
end)

RegisterNUICallback('call', function(body, answer)
    lastId = lastId + 1
    local id = lastId
    waiting[id] = answer
    TriggerServerEvent('vantix-backdoor-scanner:call', id, body.action, body.args)
    SetTimeout(15000, function()
        if waiting[id] then
            waiting[id] = nil
            answer({ ok = false, error = 'offline' })
        end
    end)
end)

RegisterNUICallback('close', function(_, answer)
    show(false)
    TriggerServerEvent('vantix-backdoor-scanner:call', 0, 'close', {})
    answer({})
end)

AddEventHandler('onResourceStop', function(name)
    if name == GetCurrentResourceName() and open then
        SetNuiFocus(false, false)
    end
end)
