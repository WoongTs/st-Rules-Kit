-- Bounded numeric grammar. No load(), libraries, user functions or environment access.
local vars = require "variables"
local M = {}
local ops = {["+"]="add", ["-"]="subtract", ["*"]="multiply", ["/"]="divide"}
local comparisons = {
  ["<"]=function(a,b) return a < b end, ["<="]=function(a,b) return a <= b end,
  [">"]=function(a,b) return a > b end, [">="]=function(a,b) return a >= b end,
  ["=="]=function(a,b) return a == b end, ["!="]=function(a,b) return a ~= b end
}
-- Only these names followed by "(" denote calls. Bare names remain input keys.
local function valid_call(name, count)
  if name == "abs" then return count == 1 end
  if name == "clamp" then return count == 3 end
  return (name == "min" or name == "max" or name == "mean") and count >= 2
end

local cache, fifo = {}, {}
local function compile(source)
  if type(source) ~= "string" or #source > 256 then return nil end
  local tokens, i = {}, 1
  while i <= #source do
    local pair = source:sub(i,i+1)
    local t = source:match("^[A-Za-z][A-Za-z0-9_]*",i) or source:match("^%d+%.%d+",i)
      or source:match("^%d+",i) or comparisons[pair] and pair or source:sub(i,i)
    if not t:match("^%s$") then tokens[#tokens+1] = t end
    if #tokens > 64 then return nil end
    i = i + #t
  end
  local key = "1 " .. table.concat(tokens," ")
  if cache[key] then return cache[key] end
  local p, program = 1, {}
  local function expression(minimum, depth)
    local t = tokens[p]
    if not t or depth > 8 then return false end
    p = p + 1
    if t == "(" then
      if not expression(1, depth+1) or tokens[p] ~= ")" then return false end
      p = p+1
    elseif t == "-" then
      if not expression(3, depth+1) then return false end
      program[#program+1] = "neg"
    elseif tonumber(t) then program[#program+1] = tonumber(t) * 1.0
    elseif t:match("^[A-Za-z]") then
      if tokens[p] == "(" then
        local count = 0
        repeat
          p = p + 1 -- opening parenthesis or comma
          if not expression(1, depth+1) then return false end
          count = count + 1
        until tokens[p] ~= ","
        if tokens[p] ~= ")" or not valid_call(t, count) then return false end
        p = p + 1
        program[#program+1] = {name=t, count=count}
      else
        program[#program+1] = "$" .. t
      end
    else return false end
    while ops[tokens[p]] do
      local op = tokens[p]
      local precedence = (op == "*" or op == "/") and 2 or 1
      if precedence < minimum then break end
      p = p + 1
      if not expression(precedence+1, depth+1) then return false end
      program[#program+1] = op
    end
    return true
  end
  if not expression(1,0) then return nil end
  local cmp = tokens[p]
  if comparisons[cmp] then
    p = p+1
    if not expression(1,0) then return nil end
    program[#program+1] = cmp
  end
  if tokens[p] then return nil end
  if #fifo >= 16 then cache[table.remove(fifo,1)] = nil end
  fifo[#fifo+1], cache[key] = key, program
  return program
end

-- The caller validates the map once and owns the set of referenced inputs.
local function run(source, values, used, numericOnly)
  local code = compile(source)
  if not code or (numericOnly and comparisons[code[#code]]) then return nil, "bad_formula" end
  local stack = {}
  for _, t in ipairs(code) do
    if type(t) == "number" then stack[#stack+1] = t
    elseif type(t) == "table" then
      local first = #stack - t.count + 1
      local result, reason
      if t.name == "abs" then
        result = math.abs(stack[first])
      elseif t.name == "clamp" then
        local lo, hi = stack[first+1], stack[first+2]
        if lo > hi then return nil, "bad_formula" end
        result = math.max(lo, math.min(stack[first], hi))
      else
        result, reason = vars.aggregate(t.name, stack, first)
        if result == nil then return nil, reason end
      end
      for i = #stack, first+1, -1 do stack[i] = nil end
      stack[first] = result
    elseif t:sub(1,1) == "$" then
      local name = t:sub(2)
      local value = rawget(values, name)
      if value == nil then return nil, "unbound" end
      if type(value) ~= "number" then return nil, "not_number" end
      stack[#stack+1], used[name] = value * 1.0, true
    elseif t == "neg" then stack[#stack] = -stack[#stack]
    else
      local b = table.remove(stack)
      local a = table.remove(stack)
      if comparisons[t] then stack[#stack+1] = comparisons[t](a,b)
      else
        local r, reason = vars.arithmetic(ops[t],a,b)
        if not r then return nil, reason end
        stack[#stack+1] = r
      end
    end
  end
  return stack[1]
end

function M.templateNumber(source, values, used)
  return run(source, values, used, true)
end

function M.evaluate(source, values)
  local n, err = vars.validate(values)
  if not n then return nil, err end
  local used = {}
  local value, reason = run(source, values, used, false)
  if value == nil then return nil, reason end
  for k in pairs(values) do if not used[k] then return nil, "unused_key" end end
  if type(value) == "boolean" then return {booleanResult = value} end
  return {numberResult = value}
end
return M
