-- STRC variables v1. Inputs are already evaluated. A caller owns any event or I/O.
local variables = { VERSION = "1.0" }

local key_pattern = "[A-Za-z][A-Za-z0-9_]*"
local token = "{{(" .. key_pattern .. ")}}"

local function finite(n)
  return n > -math.huge and n < math.huge
end

local function format_number(n, places)
  if places then
    local text = string.format("%." .. places .. "f", n)
    if text:match("^%-0%.?0*$") then return text:sub(2) end
    return text
  end
  if n == 0 then return "0" end
  -- Some Windows C runtimes pad every exponent to three digits.
  local display = string.format("%.14g", n)
  return (display:gsub("e([+-])0(%d%d)$", "e%1%2"))
end

local function validate(values)
  if type(values) ~= "table" then return nil, "not_map" end
  local count = 0
  for key, value in next, values do
    if type(key) ~= "string" or not key:match("^" .. key_pattern .. "$") then
      return nil, "bad_key"
    end
    local kind = type(value)
    if kind == "number" then
      if not finite(value) then return nil, "nonfinite" end
    elseif kind ~= "string" and kind ~= "boolean" then
      return nil, "nested_value"
    end
    count = count + 1
  end
  return count
end

-- Validate the templates before substitution. Braces or percent signs in an
-- inserted value are literal, even when they look like another variable.
local function render(texts, values, operation, templateNumber)
  local count, reason = validate(values)
  if not count then return nil, reason end
  local pattern = operation and "{{([^{}]*)}}" or token
  for _, text in pairs(texts) do
    if type(text) ~= "string" then return nil, "bad_text" end
    local rest = text:gsub(pattern, "")
    if text:find("{{{", 1, true) or text:find("}}}", 1, true)
        or rest:find("{{", 1, true) or rest:find("}}", 1, true) then
      return nil, "bad_token"
    end
  end
  local used, problem, derived = {}
  if operation and operation ~= "none" then
    if rawget(values,"result") ~= nil then return nil, "result_collision" end
    local out, err = variables.calculate(operation, {left = rawget(values,"left"), right = rawget(values,"right")})
    if not out then return nil, err end
    derived = out.numberResult
    used.left, used.right = true, true
  end
  local function replace(spec)
    if problem then return "" end
    local key, places = spec:match("^([^:]+):([0-3])$")
    if not key then
      if spec == "" or spec:find(":", 1, true) then problem = "bad_token"; return "" end
      key = spec
    end
    if not key:match("^" .. key_pattern .. "$") then
      if not templateNumber then problem = "bad_token"; return "" end
      local number, err = templateNumber(key, values, used)
      if number == nil then problem = err; return "" end
      return format_number(number, places)
    end
    local value = rawget(values, key)
    if key == "result" and derived ~= nil then value = derived end
    if value == nil then problem = "unbound"; return "" end
    if places and type(value) ~= "number" then problem = "not_number"; return "" end
    used[key] = true
    if type(value) == "number" then return format_number(value, places) end
    return tostring(value)
  end
  for _, name in ipairs(texts.title and {"title","body"} or {"textResult"}) do
    texts[name] = texts[name]:gsub(pattern, replace)
  end
  if problem then return nil, problem end
  if derived ~= nil and not used.result then return nil, "unused_result" end
  for _, text in pairs(texts) do
    if not text:find("[^ \t\r\n\f\v]") then return nil, "empty_text" end
  end
  for key in next, values do
    if not used[key] then return nil, "unused_key" end
  end
  return texts
end

function variables.renderText(template, values)
  if type(template) ~= "string" then return nil, "bad_text" end
  return render({textResult = template}, values)
end

function variables.renderMessage(title, body, values)
  if type(title) ~= "string" or type(body) ~= "string" then return nil, "bad_text" end
  return render({title = title, body = body}, values)
end

-- Both the fixed-slot commands and compiled formulas use the same arithmetic.
variables.format_number = format_number
variables.validate = validate

function variables.arithmetic(op, a, b)
  a = a * 1.0 -- avoid wrapping Lua integers
  local n
  if op == "add" then n = a + b
  elseif op == "subtract" then n = a - b
  elseif op == "multiply" then n = a * b
  elseif op == "min" then n = math.min(a,b)
  elseif op == "max" then n = math.max(a,b)
  elseif op == "divide" then
    if b == 0 then return nil, "divide_by_zero" end
    n = a / b
  else return nil, "unsupported_operation" end
  if not finite(n) then return nil, "nonfinite" end
  return n
end

-- A formula passes its argument slice on the evaluation stack, in expression order.
function variables.aggregate(op, numbers, first)
  local last = #numbers
  local n = numbers[first] * 1.0
  if op == "mean" then
    local count = last - first + 1
    for i = first + 1, last do n = n + numbers[i] end
    if finite(n) then return n / count end
    -- Scale only on overflow. Even a sum of x/count can overflow at the limit.
    local scale = 0.0
    for i = first, last do scale = math.max(scale, math.abs(numbers[i])) end
    n = 0.0
    for i = first, last do n = n + numbers[i] / scale end
    return (n / count) * scale
  end
  for i = first + 1, last do
    local result, err = variables.arithmetic(op, n, numbers[i])
    if result == nil then return nil, err end
    n = result
  end
  return n
end

function variables.calculate(operation, values)
  local count, reason = validate(values)
  if not count then return nil, reason end
  if count < 2 then return nil, "arity" end
  local ordered = operation == "subtract" or operation == "divide"
  local numbers = {}
  if ordered then
    if count ~= 2 or values.left == nil or values.right == nil then return nil, "arity" end
    numbers[1], numbers[2] = values.left, values.right
  else
    for key in pairs(values) do numbers[#numbers+1] = key end
    -- Match preview even when the hub supplies a different map iteration order.
    if count > 2 and operation ~= "min" and operation ~= "max" then table.sort(numbers) end
    for i = 1, count do numbers[i] = values[numbers[i]] end
  end
  for i = 1, count do
    if type(numbers[i]) ~= "number" then return nil, "not_number" end
  end
  local n, err = variables.aggregate(operation, numbers, 1)
  if n == nil then return nil, err end
  return {numberResult = n}
end
variables.compute = variables.calculate

function variables.compose(operation, texts, values, templateNumber)
  if type(operation) ~= "string" then return nil, "unsupported_operation" end
  return render(texts, values, operation, templateNumber)
end

-- Positional command boundary. Lua would otherwise discard surplus arguments.
local arity = { renderText = 2, renderMessage = 3, compute = 2 }
function variables.evaluate(command, ...)
  local count = arity[command]
  if not count then return nil, "unsupported_command" end
  if select("#", ...) ~= count then return nil, "arity" end
  return variables[command](...)
end

return variables
