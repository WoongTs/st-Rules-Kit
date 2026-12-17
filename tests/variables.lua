-- Run with Lua 5.3. No SmartThings SDK, device, network or test framework.
local directory = arg[0]:match("^(.*[/\\])") or ""
local variables = dofile(directory .. "../driver/src/variables.lua")
local text, message, compute = variables.renderText, variables.renderMessage, variables.compute
local cases = 0

local function expect(expected, fn, ...)
  local actual, reason = fn(...)
  assert(type(actual) == "table" and reason == nil, reason or "expected a result")
  for key, value in pairs(expected) do
    assert(actual[key] == value, "wrong " .. key .. " in case " .. (cases + 1) ..
      ": expected " .. tostring(value) .. ", got " .. tostring(actual[key]))
  end
  for key in pairs(actual) do assert(expected[key] ~= nil, "unexpected field " .. key) end
  cases = cases + 1
end

local function reject(code, fn, ...)
  local actual, reason = fn(...)
  assert(actual == nil and code == reason, "expected " .. code .. ", got " .. tostring(reason))
  cases = cases + 1
end

-- B-5a and B-5b. One shared key set across both fields, isolated per call.
local sample = {door = "closed", humidity = 63.09, temp = 23.7}
expect({title = "거실 23.7℃", body = "습도 63.09%, 온도 23.7℃\n냉장고 문 closed"},
  message, "거실 {{temp}}℃", "습도 {{humidity}}%, 온도 {{temp}}℃\n냉장고 문 {{door}}", sample)
expect({title = "거실 TV", body = "현재 전력 9W"},
  message, "거실 TV", "현재 전력 {{watts}}W", {watts = 9})
assert(sample.temp == 23.7 and sample.humidity == 63.09 and sample.door == "closed")
reject("unbound", message, "온도", "{{temp}}", {})

-- E-6 produces plain text only. Repeating a call never suppresses its result.
local speech = "거실 온도 {{t}}도, 습도 {{rh}}퍼센트입니다."
for i = 1, 2 do
  expect({textResult = "거실 온도 23.7도, 습도 63.09퍼센트입니다."},
    text, speech, {t = 23.7, rh = 63.09})
end
expect({textResult = "거실 온도 24도, 습도 61퍼센트입니다."},
  text, speech, {rh = 61, t = 24})
expect({textResult = "고정 {표기}"}, text, "고정 {표기}", {})
expect({textResult = "false, true, 0, 0, 0"}, text,
  "{{a}}, {{A}}, {{n}}, {{n}}, {{n_2}}", {a = false, A = true, n = 0, n_2 = -0.0})
expect({textResult = "1.2345678901235 / 1e-05"}, text,
  "{{a}} / {{b}}", {a = 1.2345678901234567, b = 0.00001})
expect({textResult = "1e+14, 1e+100, 1e-100"}, text,
  "{{a}}, {{b}}, {{c}}", {a = 1e14, b = 1e100, c = 1e-100})
local literal = "%1 75% {{next}} {{{bad}}} ${temp}"
expect({textResult = literal}, text, "{{s}}", {s = literal})

reject("bad_text", text, 5, {})
reject("bad_text", message, nil, "본문", {})
reject("bad_text", message, "제목", false, {})
reject("not_map", text, "고정", nil)
for _, key in ipairs({1, "_x", "온도", "a-b", "9x", "x ", ""}) do
  reject("bad_key", text, "고정", {[key] = 1})
end
for _, n in ipairs({0 / 0, math.huge, -math.huge}) do
  reject("nonfinite", text, "{{x}}", {x = n})
  reject("nonfinite", compute, "mean", {x = n, y = 0})
end
reject("nested_value", text, "{{x}}", {x = {value = 1}})
for _, bad in ipairs({"{{a", "a}}", "{{}}", "{{ a }}", "{{a.b}}", "{{{a}}}",
    "{{{a}}", "{{a}}}", "{{온도}}", "{{9}}", "{{a}} and {{"}) do
  reject("bad_token", text, bad, {a = 1})
end
reject("bad_token", message, "제목", "{{{x}}", {x = 1})
reject("unbound", text, "{{x}}", {})
reject("unused_key", message, "{{x}}", "{{x}}", {x = 1, y = false})
reject("empty_text", text, "", {})
reject("empty_text", text, "{{x}}", {x = " \t\r\n\f\v"})
reject("empty_text", message, "", "본문", {})
reject("empty_text", message, "제목", "{{x}}", {x = ""})

-- E-5 uses two arbitrary keys. No stale value or type coercion.
expect({numberResult = 24}, compute, "mean", {indoorA = 23.7, indoorB = 24.3})
expect({numberResult = 24}, compute, "mean", {indoorB = 24.3, indoorA = 23.7})
expect({numberResult = 24}, compute, "mean", {office = 25, room_2 = 23})
expect({numberResult = -1.25}, compute, "mean", {a = -2.5, b = 0})
reject("arity", compute, "mean", {a = 2})
reject("arity", compute, "mean", {b = 3})
reject("arity", compute, "mean", {})
expect({numberResult = 2}, compute, "mean", {a = 1, b = 2, c = 3})
reject("not_number", compute, "mean", {a = 1, b = "2"})
reject("not_number", compute, "mean", {a = false, b = 2})
reject("unsupported_operation", compute, "sum", {a = 1, b = 2})
reject("not_map", compute, "mean", "1,2")
reject("bad_key", compute, "mean", {1, 2})
reject("nested_value", compute, "mean", {a = 1, b = {2}})
for _, n in ipairs({0, 1e308, -1e308, 0x1p-1074, 0x4000000000000000}) do
  expect({numberResult = n}, compute, "mean", {a = n, b = n})
end
expect({numberResult = 0}, compute, "mean", {a = 1e308, b = -1e308})

assert(variables.VERSION == "1.0")
expect({textResult = "0"}, variables.evaluate, "renderText", "{{x}}", {x = 0})
reject("unsupported_command", variables.evaluate, "evaluate", "compute", "mean", {x = 0, y = 1})
reject("arity", variables.evaluate, "renderText", "OK", {}, true)
reject("arity", variables.evaluate, "renderMessage", "제목", "본문")
print("STRC variables v1: " .. cases .. " local cases passed")
