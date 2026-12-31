-- A long piece of text is not code.
local help = 'Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. Park your vehicle inside the marked area and press E to store it. '

RegisterCommand('garagehelp', function(src)
    TriggerClientEvent('chat:addMessage', src, { args = { 'Garage', help } })
end, true)
