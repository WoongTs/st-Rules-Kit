-- Only the LAN parent owns the registry. Child IDs come from the hub, never a command.
local Bridge = {}
local STORE = "strc.registry.v1"
local RETRY = 30
local profiles = {text = "strc-text-sequence", state = "strc-state"}
local titles = {text = "STRC 문구 ", state = "STRC 상태 "}

local function safe_text(value, limit)
  return type(value) == "string" and #value <= limit and value:find("%S")
    and not value:find("%c") and utf8.len(value) ~= nil
end

local function valid(key, kind, label, unit, profiles)
  return type(key) == "string" and #key <= 32 and key:match("^[a-zA-Z][a-zA-Z0-9_]*$")
    and profiles[kind] and safe_text(label, 48) and safe_text(unit, 16)
    and (kind == "state" or unit == "-")
end

local function size(t)
  local n = 0
  for _ in next, t do n = n + 1 end
  return n
end

-- The SDK can provide separate table objects for the same flat Map.
local function same(a, b)
  if rawequal(a, b) then return true end
  if type(a) ~= "table" or type(b) ~= "table" or size(a) ~= size(b) then return false end
  for key, value in next, a do
    if not rawequal(rawget(b, key), value) then return false end
  end
  return true
end

function Bridge.arguments(names, named, positional)
  if named == nil then named = {} end
  if positional == nil then positional = {} end
  if type(named) ~= "table" or type(positional) ~= "table" then return end
  local n, p = size(named), size(positional)
  if (n == 0 and p == 0) or (n > 0 and n ~= #names) or (p > 0 and p ~= #names) then return end
  local args = {}
  for index, name in ipairs(names) do
    local a, b = rawget(named, name), rawget(positional, index)
    if (n > 0 and a == nil) or (p > 0 and b == nil) then return end
    if n > 0 and p > 0 and not same(a, b) then return end
    if n > 0 then args[index] = a else args[index] = b end
  end
  return args
end

-- One synchronous job per command. Isolate even reentrant callbacks while an
-- SDK operation yields. The queue ends at event submission, not Rule execution.
function Bridge.serial(queues, id, job, log)
  local queue = queues[id]
  if queue then
    queue[#queue + 1] = job
    return
  end
  queue = {job}
  queues[id] = queue
  local i = 1
  while queue[i] and queues[id] == queue do
    local ok = pcall(queue[i])
    if not ok then log.warn("Child device command failed") end
    i = i + 1
  end
  if queues[id] == queue then queues[id] = nil end
end

function Bridge.new(parent, send, identify, connected, options)
  options = options or {}
  local storage = options.storage or STORE
  local profiles, titles = options.profiles or profiles, options.titles or titles
  local numeric = options.profiles and "calculator" or "state"
  local registry = parent:get_field(storage) or {}
  local ready, last_button = {}, {}
  local self = {parent = parent}
  local function save()
    parent:set_field(storage, registry, {persist = true})
  end
  local function status(value) send(parent, "bridge", "status", value) end

  -- Edge can retain a device's original label after a cloud rename. Only
  -- translate known factory labels for the matching automatic registration.
  function self.label(key)
    local entry,child = registry[key],ready[key]
    local name = child and child.label or entry.label
    if numeric == "calculator" then
      local n = key:match("^" .. entry.kind .. "(%d+)$")
      if entry.kind == "calculator" then
        n = n or key:match("^state(%d+)$")
        if n and (name == "STRC 상태 " .. n or name == "STRC 계산기") then return titles.calculator .. n end
      elseif n and (name == "STRC 문구 " .. n or name == "STRC 문구 생성기 " .. n) then
        return titles.text .. n
      end
    end
    return name
  end

  local function publish()
    local counts = {text = 0, [numeric] = 0}
    local lines = {}
    for key, entry in pairs(registry) do
      local child = ready[key]
      local name = self.label(key)
      if child then counts[entry.kind] = counts[entry.kind] + 1 end
      local mark = child and "" or (entry.id and " · 연결 확인 필요" or " · 등록 대기")
      if numeric == "state" then
        local unit = entry.unit == "-" and "" or " (" .. entry.unit .. ")"
        local tag = entry.kind == "text" and "문구" or "숫자"
        name = key .. " · " .. tag .. " · " .. name .. unit
      end
      lines[#lines + 1] = name .. mark
    end
    table.sort(lines)
    local list = ""
    for i, line in ipairs(lines) do
      if #list + #line > 900 then
        list = list .. "\n외 " .. (#lines - i + 1) .. "대"
        break
      end
      list = list == "" and line or list .. "\n" .. line
    end
    local summary = numeric == "calculator" and "문구 %d대 · 계산기 %d대" or "문구 %d대 · 상태 %d대"
    send(parent, "bridge", "summary", summary:format(counts.text, counts[numeric]))
    if options.overview then options.overview(counts[numeric], counts.text) end
    local empty = numeric == "calculator" and "연결된 기기 없음" or "등록된 자녀 없음"
    send(parent, "bridge", "children", list == "" and empty or list)
  end

  -- Called after initialization, not from a child added/init callback. A missing
  -- match on startup is not evidence of deletion. Never adopt a replacement ID.
  function self.refresh()
    local changed, missing = false, false
    for key, entry in pairs(registry) do
      local child = parent:get_child_by_parent_assigned_key(key)
      if child and child.id and (not entry.id or entry.id == child.id)
          and identify(child, entry.kind) then
        if not entry.id then
          entry.id, entry.requested = child.id, nil
          changed = true
        end
        if not ready[key] then
          ready[key] = child
          connected(child, entry.kind, key, entry.unit)
        end
      else
        ready[key] = nil
        missing = true
      end
    end
    if changed then save() end
    publish()
    status(missing and "자녀 연결 확인 중" or "준비됨")
  end

  function self.binding(device, kind)
    for key, child in pairs(ready) do
      if child.id == device.id and registry[key].kind == kind and identify(device, kind) then
        return registry[key]
      end
    end
  end

  -- Report only this parent's registrations. Called on demand, never during polling.
  function self.visit(visitor)
    for key,entry in pairs(registry) do
      local child = ready[key]
      visitor(key, entry.kind, self.label(key), child, entry.id ~= nil)
    end
  end

  function self.removed(device)
    for key, entry in pairs(registry) do
      if entry.id == device.id then
        ready[key], registry[key] = nil, nil
        save()
        publish()
        status("자녀 등록 해제")
        return
      end
    end
  end

  function self.create(driver, key, kind, label, unit)
    if not valid(key, kind, label, unit, profiles) then return status("등록 인자 오류") end
    local previous = registry[key]
    if previous and (previous.kind ~= kind or previous.label ~= label or previous.unit ~= unit) then
      return status("변수 키 충돌")
    end
    if previous and previous.id then
      return status(ready[key] and "이미 등록됨" or "기존 연결 확인 필요")
    end
    local now = os.time()
    if previous and now - previous.requested < RETRY then return status("등록 처리 중") end
    if parent:get_child_by_parent_assigned_key(key) then
      self.refresh()
      return status(previous and "기존 연결 확인 필요" or "변수 키 충돌")
    end
    registry[key] = {kind = kind, label = label, unit = unit, requested = now}
    save()
    local ok, result = pcall(driver.try_create_device, driver, {
      type = "EDGE_CHILD", parent_device_id = parent.id, parent_assigned_child_key = key,
      profile = profiles[kind], label = label, manufacturer = options.manufacturer or "STRC",
      model = (options.models or profiles)[kind]
    })
    if not ok or result == false then
      registry[key] = previous
      save()
      return status("자녀 등록 실패")
    end
    publish()
    status("등록 요청됨")
  end

  function self.button(driver, kind)
    local now = os.time()
    if last_button[kind] and now - last_button[kind] < 3 then return status("추가 요청 확인 중") end
    last_button[kind] = now
    local n = 1
    while true do
      local entry = registry[kind .. n]
      -- Migrated calculators keep their original stateN keys and numbers.
      local migrated = kind == "calculator" and registry["state" .. n]
      if not entry and not (migrated and migrated.kind == kind) then break end
      if entry and not entry.id then
        return self.create(driver, kind .. n, kind, entry.label, entry.unit)
      end
      n = n + 1
    end
    self.create(driver, kind .. n, kind, titles[kind] .. n, "-")
  end

  return self
end

return Bridge
