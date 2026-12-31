SetHttpHandler(function(req, res)
    res.send(json.encode({ players = #GetPlayers() }))
end)
