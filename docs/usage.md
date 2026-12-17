# Rules Kit 1.1 사용법

신규 기기의 제조사 설정은 `Rules Kit`, 지원 정보는 `WoongTs`다. 새로 추가하는 부모는 **Rules Kit**(Manager), 계산기는 **RK Calc 1**(Calc), 문구 생성기는 **RK Text 1**(Text)로 표시하도록 요청한다. 두 종류 모두 추가할 때 유형별로 사용 가능한 번호를 붙인다. 드라이버가 기존 기기 이름을 바꾸지 않는다. 앱에서 바꾼 이름이 허브에 반영되지 않을 때를 위해 현황판과 부모 요약에서 구버전의 기본 이름만 새 이름으로 표시한다. 표시 이름을 바꿔도 패키지 키와 `strc.*` Capability ID는 유지한다.

### 1.0에서 업그레이드

기존 기기 ID와 자녀 등록 키를 보존한다. 상태 표시기는 계산기로, 문구 기기는 문구 생성기로 전환한다. 이전 값은 새 슬롯에 복사하지 않는다. 기존 Rule의 명령과 결과 참조는 호환되지 않으므로 연결된 Rule이 있다면 전환 전에 확인한다. 기기 변경만으로 Rule을 변경하거나 문구를 다시 발행하지 않는다.

### Edge 드라이버 작동 방식

**Rule이 언제 무엇을 읽을지 정하고, Edge 자녀 기기가 전달받은 값으로 한 번 계산하거나 문구를 만든다.** 숫자를 그대로 기억할 수도 있다. 자녀 기기는 센서를 주기적으로 조회하지 않는다. 계산 결과를 조건에 쓰거나 문장을 스피커로 읽는 동작은 Rule에서 지정한다.

| 기기 | 역할 | 어디에서 확인하나 |
|---|---|---|
| 부모 | 자녀 등록과 연결 상태, 현황판 주소, 공통 가이드 제공 | `strc.overview`의 `summary`, `strc.bridge`의 `children`, `strc.address`의 `url`, `strc.ruleGuideForAi` |
| 계산기 | 숫자 보존, 연산, 비교 | `strc.calculator`에 명령을 보내고 결과 형식에 따라 `strc.numbers`, `strc.integers`, `strc.booleans`에서 읽는다. |
| 문구 생성기 | 입력값을 한 문장이나 제목·본문으로 조합 | `strc.composer`에 명령을 보내고 한 문장은 `strc.messages`, 제목과 본문은 `strc.notices`에서 읽는다. |

부모 상세 화면에는 **기기 구성**, **변수 현황판**, **상태**와 계산기 추가·문구 생성기 추가·목록 새로고침 버튼을 둔다. `strc.bridge`의 `summary`와 `children`에는 자녀 수와 목록이 있다. 변수 목록은 각 자녀의 `bindings` 또는 웹 현황판에서 확인한다.

기기 목록에서 부모와 해당 자녀의 Capability를 확인하고 **자녀 기기 ID와 `main`**을 지정한다. `variableKey`는 자녀를 구분하는 등록 키다. 계산기와 문구 생성기는 각각 여러 대 추가할 수 있다. 한 대에 변수 20개를 두므로 기존 기기의 빈 슬롯을 먼저 확인한다. **RK Calc 1**과 **RK Calc 2**의 `varA`는 서로 독립적이다.

자녀 상세 카드에는 **사용 중인 변수**와 **상태**를 표시한다. 카드는 `status`를 직접 읽는다. `displayStatus`는 번역 경로로만 쓰며 값을 발행하지 않는다. `status`에는 `varA · conflict`처럼 문제가 발생한 슬롯과 오류 코드가 함께 남는다. 각 변수의 사용 가능 여부는 계속 `bindings`의 해당 슬롯에서 확인한다. 규격 버전은 기기 상태의 `protocolVersion`으로 조회한다.

#### 한국어와 영어

앱 카드와 웹 현황판은 [공통 용어와 번역](../capabilities/i18n.mjs)을 사용한다. 웹은 브라우저의 선호 언어 중 먼저 나오는 한국어 또는 영어로 열리며, 둘 다 없으면 영어로 열린다. 사용자 기기 이름, 변수명, 단위, 입력한 문구와 생성 결과는 그대로 둔다.

| 한국어 | English |
|---|---|
| 기기 구성 | Device overview |
| 변수 현황판 | Variable dashboard |
| 계산기 / 문구 생성기 | Calculator / Text composer |
| 사용 중인 변수 | Variables in use |
| 상태 / 준비됨 | Status / Ready |

기기 이름, 수량 요약과 영어 필터에서는 `Calc`와 `Text`를 짧은 이름으로 쓴다. 예를 들어 `Calc 2 · Text 1`은 연결된 계산기 2대와 문구 생성기 1대를 뜻한다.

#### 변수 현황판

부모 기기가 LAN에 현황판을 제공한다. 기본 조회와 반납에 PAT는 필요하지 않다.

1. 휴대폰을 허브와 같은 LAN에 연결하고 부모 기기의 **변수 현황판** 카드에서 주소를 확인한다.
2. 갤럭시 AI 셀렉트로 `http://`부터 포트 번호 끝까지 선택해 열거나, 브라우저 주소창에 전체 주소를 직접 입력한다. 허브나 드라이버를 재시작하면 주소가 바뀔 수 있다.
3. 계산기·문구별로 사용량과 최근 결과를 본다. 자녀의 사용량을 누르면 미배정 목록이 열린다. **확인 필요**는 갱신 대기, 오류, 자녀 연결 문제를 모아 보여 준다.
4. 변수 행을 누르면 키, 결과 속성, 형식, 단위, 마지막 성공 시각과 상태가 펼쳐진다. 현황판과 Rule 명령에서 같은 슬롯명 `varA`~`varT`를 사용한다.
5. **새로고침**을 누르면 검색·필터·펼친 항목을 유지하면서 데이터를 다시 읽는다. 긴 문구는 목록에 앞부분만 싣고 펼칠 때 전체 내용을 받는다. 조회 중 결과가 바뀌었다면 새로고침해 다시 확인한다.
6. **Rules**에서 **PAT 발급**을 열고 **장치, Rules**의 읽기 권한을 선택한다. 발급한 PAT를 입력해 **조회**하면 변수별 갱신 Rule과 읽는 Rule이 표시된다. 여러 Rule이 갱신하면 이름과 개수를 표시한다. 키나 형식·단위가 다르면 충돌로 표시한다. 사용 중지된 Rule과 미배정 슬롯 참조도 확인한다. 앱에서 만든 루틴과 작성 중인 초안은 별도로 확인한다. 새로고침하면 조회 결과가 지워진다.
7. 변수를 펼쳐 **반납**을 누른 뒤 자녀와 슬롯, 키, 현재 값과 연결 정보를 확인한다. 한 번 확인하면 배정이 해제된다. PAT 없이도 반납할 수 있다. 자동화에서 쓰는 변수는 먼저 참조를 정리한다. 같은 슬롯에 새 변수를 배정하려면 새 키를 쓴다.

화면은 브라우저의 시스템 글꼴을 쓴다. 별도 폰트나 외부 스크립트를 받지 않는다. 검색과 필터는 내려받은 목록에서 처리한다. 자동 새로고침은 없고, 조회 시 Rule 실행·계산·이벤트 재발행도 없다. 마지막 정상값을 복원하면 원래 갱신 시각을 표시한다. 미배정 슬롯은 아직 실행되지 않은 Rule이 쓸 수 있다.

**별도 인증이 없는 HTTP 화면이다.** 허브에 접근 가능한 사설망의 다른 기기에서도 변수와 문구를 읽고 변수를 반납할 수 있다. 브라우저가 PAT를 SmartThings HTTPS API에만 보내며 저장하지 않는다. 현황판 자체는 전송 중 변조될 수 있어 신뢰하는 LAN에서만 사용한다. 외부로 포트를 개방하지 않는다.

#### 처음 쓰기와 기존 값 읽기

1. **배정 확인** · 자녀의 `usage`와 `bindings`를 본다. `0 / 20`과 `{}`는 배정된 변수가 없다는 뜻이다. 오류 슬롯도 사용 중이다. 첫 실행 전인 Rule과 초안도 확인한다. 점등처럼 지연에 민감한 경우에는 제어 기기와 같은 허브의 자녀를 우선 사용한다.
2. **처음 쓰기** · 비어 있는 `slot`과 자녀 안에서 고유한 `key`를 고른다. 첫 정상 명령에서 키, 출력 형식과 단위가 정해진다. 같은 용도라면 이 세 가지를 유지하고 표시명, 수식, 입력 기기·입력 이름과 문구 서식을 고칠 수 있다.
3. **결과 연결** · 명령의 첫 인자 `slot`에는 `varA`~`varT` 중 하나를 대소문자 그대로 쓴다. `bindings`, 결과, `strc.sequences`에도 같은 이름을 쓴다. 예를 들어 일반 숫자 형식의 계산기 `varC`의 값은 `strc.numbers.varC`에, 순번은 `strc.sequences.varC`에 기록된다. 다른 자녀의 `varC`와는 독립적이다.
4. **기존 값 사용** · 빈 슬롯에도 읽는 Rule을 미리 작성할 수 있다. 저장값을 읽는 분기에서만 `bindings`의 해당 슬롯 `state`가 기대 키와 같은지 한 번 확인한다. 처음 쓰는 명령에는 이 조건을 걸지 않는다. 0과 거짓도 유효한 값이다.

명령을 보낸 직후 같은 실행에서 다시 읽으면 이전 값일 수 있다. 새 결과가 필요하면 **결과가 바뀌는 시점** 또는 **생성 순번이 바뀌는 시점**을 골라 후속 분기나 Rule을 실행한다. 드라이버는 결과를 먼저 발행하고 순번을 올린다. [문구 생성과 스피커 연결 예시](#3-생성한-문구를-스피커에-전달하기)를 참조한다.

#### AI용 가이드 조회

[에이전트 가이드](agent-guide.md)는 SmartThings CLI로 기기를 찾고 Rule을 설계해 저장한 뒤 동작을 확인하는 과정을 설명한다. [습도 안내 예제](agent-guide.md#8-write-and-save-rules)는 습도 안내 스위치를 켜거나 끌 때마다 거실, 침실, 욕실의 평균 습도와 가장 습한 방을 한 번씩 방송한다.

이 예제에는 **RK Text 한 대와 빈 슬롯 하나**가 필요하다. 아래에서 `templateSyntax.value`에 `{{mean(` 예시가 있는지 확인한다. 같은 1.1이라도 이전 설치판은 수식 템플릿을 지원하지 않을 수 있다.

1. 첫 번째 Rule은 `changes.operand`로 습도 안내 스위치의 `switch.switch` 변화를 감지한다. 꺼짐에서 켜짐으로, 켜짐에서 꺼짐으로 바뀔 때 모두 세 방의 습도를 비교한다. 거실, 침실, 욕실 순으로 가장 습한 방을 한 곳 골라 그 분기에서만 `renderText`를 실행한다. `operation`은 `none`으로 두고 세 센서값을 `living`, `bedroom`, `bathroom`에 연결한다. 센서는 `Never`로 읽어 습도만 바뀔 때는 방송하지 않는다.
2. 두 번째 Rule은 문구 생성기의 `strc.sequences.varF`가 바뀔 때 `strc.messages.varF`의 문장을 스피커에 전달한다. 거실 45%, 침실 55%, 욕실 65%라면 “우리 집 평균 습도는 55%이며, 가장 습한 곳은 65%를 기록한 욕실입니다.”가 된다.

욕실을 고른 분기에서는 다음 서식을 쓴다.

```text
우리 집 평균 습도는 {{mean(living,bedroom,bathroom):0}}%이며, 가장 습한 곳은 {{bathroom:0}}%를 기록한 욕실입니다.
```

방 이름이 필요 없으면 조건 분기를 생략하고 한 서식에서 평균과 `{{max(living,bedroom,bathroom):0}}`을 함께 구한다. 수식들은 한 명령에 전달된 같은 값을 쓴다. 방 이름을 고르는 조건과 명령 인자는 각각 센서값을 참조하므로 두 시점의 값은 다를 수 있다.

[내장 가이드](../guides/guide.mjs)는 부모에 공통 사용법을 두고 자녀의 명령 Capability에 해당 기능의 문법과 예시를 둔다. CLI에서 다음 명령의 자리표시자를 실제 기기 ID로 바꾸면 응답의 `<필드>.value`에서 본문을 읽을 수 있다. 예를 들어 계산기의 문법은 `numberOutput.value`에 있다. 정의만 조회하면 속성명과 조회 안내를 받는다.

```sh
smartthings devices:capability-status "<parent>" main strc.ruleGuideForAi --json
smartthings devices:capability-status "<calculator>" main strc.calculator --json
smartthings devices:capability-status "<text>" main strc.composer --json
```

| 조회 대상 | 가이드 필드 | 내용 |
|---|---|---|
| 부모 `strc.ruleGuideForAi` | `overview`, `childDevices`, `slotLifecycle`, `savedValues`, `howItWorks`, `triggers` | 자녀 선택, 슬롯명, 첫 쓰기, 저장값 유효성, 완료 신호와 반복 방지 |
| 계산기 `strc.calculator` | `numberOutput`, `ruleArguments`, `bindingCheck`, `numberToCommand`, `numberToText` | 계산·수식 문법, 인자 배열, 저장값 조건, 숫자를 명령 인자나 문구 입력으로 전달하는 예시 |
| 문구 생성기 `strc.composer` | `textOutput`, `templateSyntax`, `ruleFlow`, `reuseText` | 문구·서식 문법, 생성한 문구를 전달하거나 [저장한 문구를 나중에 읽는 예시](#7-저장한-변수를-나중에-다시-사용하기) |

자녀의 `usage`·`bindings`를 확인할 때 해당 가이드도 함께 온다. 계산기 결과를 문구 생성기로 넘기는 작업에는 두 자녀를 모두 조회한다. 가이드는 각 기기 초기화 시 한 번 발행하며 슬롯 갱신과 목록 새로고침 때는 반복 발행하지 않는다.

ST Rules Copilot의 `inspectCapabilityContext`를 사용할 때는 부모와 사용할 자녀를 같은 `targets` 배열에 넣을 수 있다. `componentId`는 `main`, `include.deviceStatus`는 `true`로 지정하고 `deviceStatus.<필드>.value`를 읽는다.

### 1.1 문법 가이드

#### 명령과 인자 순서

명령은 선택한 자녀의 `main`에서 실행한다. 첫 인자는 `varA`~`varT` 중 하나다. 결과, `bindings`와 `strc.sequences`는 같은 슬롯명을 쓴다. 자녀가 다르면 같은 이름의 슬롯을 독립적으로 쓸 수 있다.

| 명령 | 인자 | 결과 |
|---|---|---|
| `compute` | `slot, key, operation, label, unit, values` | 숫자 |
| `formula` | `slot, key, expression, label, unit, values` | 기본 숫자. 비교식은 참 `1`, 거짓 `0`. `int(…)`는 정수, `bool(비교식)`은 불리언 |
| `renderText` | `slot, key, operation, label, template, values` | `strc.messages` 문자열 |
| `renderMessage` | `slot, key, operation, label, title, body, values` | `strc.notices`의 `{title, body}` 객체 |

문구 생성기 한 대에서 두 명령은 **총 20개 슬롯을 공유**한다. `renderText`가 배정한 슬롯에 `renderMessage`를 덮어쓸 수 없다. 기존 값을 사용할 때 `strc.composer.bindings`의 해당 슬롯에서 `state`가 기대 키와 같은지 확인한다. `kind`가 `text`이면 `strc.messages`, `message`이면 `strc.notices`를 읽는다.

- `key`는 자녀 안에서 고유한 변수 키다. 영문자로 시작하고 영문자·숫자·밑줄을 합쳐 32자까지 쓴다. `label`에는 비어 있지 않은 표시명을 넣는다. `unit`은 결과 단위다. 단위가 없으면 `"-"`를 쓴다.
- `values` 앞의 인자는 각각 `{"string":"…"}`으로 감싼다. 마지막 인자는 한 단계의 `{"map":{…}}`이다. 항목 이름은 영문자로 시작하며 영문자·숫자·밑줄을 쓴다. 값으로 `integer`, `decimal`, `string`, `boolean` 또는 `device` 피연산자를 쓴다. 입력으로만 읽을 기기 참조에는 `trigger: "Never"`를 지정한다.
- `compute`의 `mean`(평균), `add`(합계), `multiply`(곱), `min`(최솟값), `max`(최댓값)는 맵에 전달된 숫자 **두 개 이상을 모두** 사용한다. 이름은 자유롭게 정한다. `subtract`, `divide`는 `left`, `right`만 받으며 각각 왼쪽 값에서 오른쪽 값을 빼거나 왼쪽 값을 오른쪽 값으로 나눈다.
- `formula`는 입력 이름, 숫자, 괄호, 단항 음수, 사칙연산, 아래 함수와 마지막 비교 한 번을 지원한다. 비교 기호는 `<`, `<=`, `>`, `>=`, `==`, `!=`다. 수식은 256바이트, 64토큰, 해석 깊이 8까지다. 조건 분기는 Rule의 `if`에 둔다.
- 문구에서 이름을 치환하거나 수식을 계산할 때는 `operation`에 `none`을 지정한다. 중간 계산값을 다른 Rule에도 써야 한다면 [계산기 결과를 문구로 전달](#5-계산-결과를-문구의-map에-넣기)할 수 있다.
- 같은 용도의 안내라면 분기마다 서식과 입력 이름을 바꿀 수 있다. 예를 들어 같은 `renderText` 슬롯에 `전력 {{w:1}} W`와 `전원 꺼짐`을 쓸 수 있다. 각 명령에는 해당 문구의 입력만 전달한다. 따로 기억하거나 다른 곳으로 보낼 문구는 슬롯을 구분한다.
- 측정값에 `x - 0.5`처럼 상수를 더하거나 뺄 때 상수는 측정값과 같은 단위로 해석한다. 로컬 미리보기는 단위 추정·누락과 물리량·단위 불일치에 경고만 표시한다. 조도를 조명 밝기로 환산하는 경우처럼 결과 단위를 직접 지정할 수 있다. 기존 슬롯의 고정 단위는 유지한다.

#### 문구에 수식 넣기

`renderText`의 서식과 `renderMessage`의 제목·본문에 `{{name}}`과 `{{수식}}`을 함께 쓸 수 있다. 숫자 뒤에 `:0`부터 `:3`까지 붙이면 표시할 소수 자릿수가 정해진다. 예를 들어 `a=45`, `b=55`, `c=65`를 전달하면 다음과 같이 표시한다.

- `평균 {{mean(a,b,c):1}}%, 최고 {{max(a,b,c):0}}%` → 평균 55.0%, 최고 65%
- `차이 {{max(a,b,c) - min(a,b,c)}}%p` → 차이 20%p
- 제목 `평균 {{mean(a,b):0}}%`, 본문 `욕실 {{c:0}}%` → 제목 “평균 50%”, 본문 “욕실 65%”

수식에는 숫자와 입력 이름, 괄호, 단항 음수, 사칙연산과 [수식 함수](#수식-함수)를 쓴다. 각 수식의 한도는 256바이트, 64토큰, 해석 깊이 8이다. 비교식과 `int(…)`, `bool(…)`은 계산기 명령에서만 쓴다. 입력으로 전달한 문자열 안의 중괄호는 그대로 표시한다.

입력은 같은 명령의 전체 서식에서 적어도 한 번씩 사용한다. 제목과 본문에 나누어 써도 된다. 입력이 빠지거나 수식 하나라도 실패하면 새 문구와 순번을 발행하지 않는다. 0은 유효한 입력이다.

기존 두 값 연산과도 함께 쓸 수 있다. `operation`으로 `add` 등 7개 연산 중 하나를 지정하면 `left`와 `right`만 계산해 `{{result}}` 또는 `{{result:0}}` 같은 별도 자리표시자에 표시한다. 이 경우 `result`는 입력 키나 수식 안의 변수로 쓰지 않는다. 예를 들어 `subtract`와 `left=180`, `right=43`을 쓰면 `사용률 {{right / left * 100:0}}%, 교체까지 {{result:0}}일`은 “사용률 24%, 교체까지 137일”이 된다.

#### 수식 함수

| 함수 | 사용 예 | 동작 |
|---|---|---|
| `mean` | `int(mean(a,b,c))` | 두 값 이상의 평균을 낸다. 이 예시에서는 정수로 반올림한다. |
| `min`, `max` | `max(a,b,c) - min(a,b,c)` | 각각 두 값 이상의 최솟값과 최댓값을 구한다. 이 예시는 최댓값과 최솟값의 차이를 계산한다. |
| `abs` | `bool(abs(now - target) >= 2)` | 차이의 절댓값이 2 이상인지 비교한다. |
| `clamp` | `int(clamp(level + 5, 10, 100))` | 값을 하한과 상한 사이로 제한한다. 하한이 상한보다 크면 오류다. |

함수 안에 수식이나 다른 함수를 넣을 수 있다. `compute`는 전달된 항목만 계산하므로 세 입력 중 두 개만 도착해도 계산할 수 있다. 세 값이 모두 필요하다면 `formula`에 `mean(a,b,c)`처럼 이름을 명시한다. 수식에서 참조하는 값이 빠지면 새 결과를 발행하지 않는다.

합계·평균·최솟값·최댓값과 범위 제한에는 같은 종류와 단위의 값을 사용한다. 자동 단위 변환은 없다. 예를 들어 `compute`의 `multiply`로 전력(W)과 시간(h)을 곱하면 Wh다. 여러 측정값을 곱할 때 미리보기에서 결과 단위 확인을 요청한다. 수식의 `*`와 문구의 곱셈에도 같은 경고가 적용된다.

#### 계산기 출력 형식 선택

계산기 한 대에 총 20칸이다. 첫 쓰기의 결과 형식과 단위를 유지한다. 기존 값은 `bindings`의 해당 슬롯에서 `state`가 기대 키와 일치할 때만 읽는다. 수신 명령이 정수를 요구하면 계산 결과가 소수점 없이 보이더라도 `int(…)`를 쓴다.

| `formula` 수식 | 결과 속성 | `bindings.kind` |
|---|---|---|
| `x`, `a / b` | `strc.numbers` | `number` |
| `a > b` | `strc.numbers`의 1 또는 0 | `boolean` (기존 호환) |
| `int(x)`, `int(a / b)` | `strc.integers` | `integer` |
| `bool(a > b)` | `strc.booleans`의 `true` 또는 `false` | `bool` |

`int`와 `bool`은 수식 전체를 한 번만 감싼다. 정수는 최종값을 가장 가까운 정수로 반올림한다. 정확히 절반이면 0에서 멀어진다. 예를 들어 2.5는 3, -2.5는 -3이다. 부호 있는 32비트 범위를 넘으면 실패하며 기기별 허용 범위는 Rule에서 확인한다. 불리언은 비교식과 단위 `"-"`를 쓰고, Rule에서 `{"boolean":true}` 또는 `{"boolean":false}`와 비교한다.

계산 명령은 `compute`와 `formula` 두 가지다. 정수와 불리언은 `formula`에서 지정한다. 예를 들어 세 값의 평균을 정수로 전달하려면 `int(mean(a,b,c))`를 사용한다. 명령 접수 후 결과 속성과 완료 순번까지 확인한다.

#### 활용 예시

`<sw>`는 스위치, `<meterA>`, `<meterB>`, `<meterC>`는 전력계, `<calculator>`는 계산기, `<text>`는 문구 생성기, `<speaker>`는 스피커의 실제 기기 ID로 교체한다. 쓰기 예시는 빈 슬롯을 가정한다. 다른 Rule이 만든 값을 읽는 5·6번은 해당 쓰기 Rule과 함께 사용한다. 기기, 단위, 슬롯 배정 상태와 대상 명령의 인자 형식을 먼저 확인한다.

| 용도 | 명령 | 연산 또는 서식 | 평가된 입력 | 발행 결과 |
|---|---|---|---|---|
| 현재 측정값을 그대로 보존 | `formula` | `x` | `x=38` (W) | 숫자 `38` |
| 작업대 소비전력 합계 | `compute` | `add` | `pc=38, display=7, light=5` (W) | 숫자 `50` |
| 상자와 낱개를 합친 재고 | `formula` | `packs * size + loose` | `packs=3, size=8, loose=5` | 숫자 `29` |
| 남은 소모품의 예상 사용 일수 | `formula` | `(total - used) / daily` | `total=90, used=30, daily=4` | 숫자 `15` |
| 저장 공간이 90% 이상 찼는지 확인 | `formula` | `used / capacity >= 0.9` | `used=90, capacity=100` | 숫자 `1`. `used=89`이면 `0` |
| 표시용 전력 반올림 | `renderText` | `none`, `전력 {{w:1}} W` | `w=12.34` | `전력 12.3 W` |
| 공기질 측정값과 위치 결합 | `renderText` | `none`, `{{room}} CO₂ {{ppm:0}} ppm` | `room="서재", ppm=712.3` | `서재 CO₂ 712 ppm` |
| 포장 단위당 가격 표시 | `renderText` | `divide`, `개당 {{result:0}}원` | `left=4800, right=6` | `개당 800원` |
| 필터 교체 안내 | `renderMessage` | `subtract`, `교체까지 {{result:0}}일` | `left=180, right=43` | 제목 `필터 점검`과 본문 `교체까지 137일` |

표의 입력은 기기 참조를 숫자나 문자열로 바꾼 뒤의 값이다. 다음 예시는 실제 Rule JSON의 형태를 보여 준다. 나눗셈의 분모가 0이면 새 결과를 내지 않는다. 문구의 반올림은 원래 숫자에 영향을 주지 않는다.

##### 1. 기기 세 대의 값을 받는 계산 명령

`strc.calculator`의 `compute`에 넘기는 `arguments` 배열이다. 세 전력계를 입력으로만 읽는다. 계산기는 `strc.numbers.varA`에 숫자를 기록하고 `strc.sequences.varA`의 순번을 올린다.

<!-- example:sum -->
```json
[
  {"string":"varA"}, {"string":"deskLoad"}, {"string":"add"},
  {"string":"작업대 합계"}, {"string":"W"},
  {"map":{
    "pc":{"device":{"devices":["<meterA>"],"component":"main","capability":"powerMeter","attribute":"power","trigger":"Never"}},
    "display":{"device":{"devices":["<meterB>"],"component":"main","capability":"powerMeter","attribute":"power","trigger":"Never"}},
    "light":{"device":{"devices":["<meterC>"],"component":"main","capability":"powerMeter","attribute":"power","trigger":"Never"}}
  }}
]
```

##### 2. 수식에 여러 이름과 고정값 넣기

`strc.calculator`의 `formula`에 넘기는 `arguments`다. 단위가 없는 수량을 계산한다. 포장 단위 `size`는 고정하고 다른 입력만 기기 참조로 바꿀 수도 있다. 위 재고 예시의 결과는 `strc.numbers.varB`에서 읽는다.

<!-- example:stock -->
```json
[
  {"string":"varB"}, {"string":"stock"}, {"string":"packs * size + loose"},
  {"string":"재고"}, {"string":"-"},
  {"map":{"packs":{"integer":3},"size":{"integer":8},"loose":{"integer":5}}}
]
```

##### 3. 생성한 문구를 스피커에 전달하기

문구 생성기 한 대에서 두 결과 형식이 20개 슬롯과 순번을 공유한다. `renderText`로 쓴 `varD`는 `strc.messages.varD`에서 읽는다. 스피커의 문자열 인자에 이 속성을 직접 연결한다. 같은 자녀에서 `renderMessage`를 쓰려면 별도 슬롯을 선택한다.

내장 가이드의 `ruleFlow`는 **독립된 Rule 두 개**를 배열로 보여 준다. 각 객체를 하나씩 미리보기한다. 별도 스위치를 끄면 현재 소비전력을 한 번 안내한다. 스위치가 꺼져 있는 동안 전력이 변해도 다시 말하지 않는다.

1. `changes.equals`가 스위치의 `off` 진입을 감지하면 문구 생성기의 `varD`에 문장을 쓴다. 전력이 12.34 W이면 `전력 12.3 W`가 된다.
2. 같은 문구 생성기의 `strc.sequences.varD`가 바뀌면 스피커에 `speak` 명령을 보낸다. **명령을 받을 기기는 `<speaker>`이고, 인자 값을 읽을 기기는 `<text>`다.** `arguments[0]`에 `strc.messages.varD`를 가리키는 `device` 객체를 직접 넣는다.

<!-- example:flow -->
```json
[
  {
    "name":"전력 문구 생성",
    "actions":[
      {"if":{
        "changes":{
          "id":"off",
          "equals":{
            "left":{"device":{"devices":["<sw>"],"component":"main","capability":"switch","attribute":"switch","trigger":"Always"}},
            "right":{"string":"off"}
          }
        },
        "then":[{"command":{
          "devices":["<text>"],
          "commands":[{
            "component":"main",
            "capability":"strc.composer",
            "command":"renderText",
            "arguments":[
              {"string":"varD"}, {"string":"watts"}, {"string":"none"},
              {"string":"W"}, {"string":"전력 {{w:1}} W"},
              {"map":{"w":{"device":{"devices":["<meterA>"],"component":"main","capability":"powerMeter","attribute":"power","trigger":"Never"}}}}
            ]
          }]
        }}]
      }}
    ]
  },
  {
    "name":"전력 문구 읽기",
    "actions":[
      {"if":{
        "changes":{
          "id":"ready",
          "operand":{"device":{"devices":["<text>"],"component":"main","capability":"strc.sequences","attribute":"varD","trigger":"Always"}}
        },
        "then":[{"command":{
          "devices":["<speaker>"],
          "commands":[{
            "component":"main",
            "capability":"speechSynthesis",
            "command":"speak",
            "arguments":[
              {"device":{"devices":["<text>"],"component":"main","capability":"strc.messages","attribute":"varD","trigger":"Never"}}
            ]
          }]
        }}]
      }}
    ]
  }
]
```

`{"string":"전력 12.3 W"}`를 넘기면 고정된 문장만 나온다. 위 예시에서 `trigger: "Never"`인 기기 인자는 명령 실행 시점의 문장을 읽는다. 같은 문장이 다시 만들어져도 순번이 바뀌므로 읽을 수 있다.

**같은 입력 이벤트가 연속으로 올 수 있으면 생성과 결과 사용을 두 Rule로 나눈다.** 첫 Rule은 입력 이벤트에만, 둘째 Rule은 완료 순번 변화에만 반응한다. 한 Rule에서 생성 조건을 단순히 ‘스위치가 꺼져 있음’으로 두면 완료 순번이 바뀔 때 문구를 다시 생성해 반복될 수 있다.

##### 4. 문구 안에서 계산해 제목과 본문 만들기

`strc.composer`의 `renderMessage`에 넘기는 `arguments`다. 남은 일수를 본문에만 쓰므로 중간 숫자용 변수가 필요 없다. `strc.notices.varE`에 `{"title":"필터 점검","body":"교체까지 137일"}`이 한 번에 기록된다. 제목과 본문은 같은 입력을 한 번만 받아 한 쌍으로 만든다. 한 번의 갱신에서 `strc.sequences.varE`가 한 번 증가한다. 이 객체를 그대로 받는 명령에만 전달하며 문구 생성 자체로 푸시를 발송하지 않는다. `speak`처럼 문자열을 요구하는 명령에는 3번의 `renderText`를 사용한다.

<!-- example:message -->
```json
[
  {"string":"varE"}, {"string":"filterLife"}, {"string":"subtract"},
  {"string":"필터"}, {"string":"필터 점검"}, {"string":"교체까지 {{result:0}}일"},
  {"map":{"left":{"integer":180},"right":{"integer":43}}}
]
```

##### 5. 계산 결과를 문구의 Map에 넣기

내장 가이드의 `numberToText`다. 1번의 합계가 계산될 때마다 `<calculator>`의 `strc.sequences.varA`를 감지하고, 같은 계산기의 `strc.numbers.varA`를 `map.w`로 읽는다. 38 W, 7 W, 5 W의 합계 50을 받으면 `<text>`의 `strc.messages.varF`에 `합계 50 W`가 기록된다. 계산기와 문구 생성기의 슬롯은 서로 독립적이다.

<!-- example:format -->
```json
{
  "name":"합계 표시",
  "actions":[
    {"if":{
      "changes":{
        "id":"total",
        "operand":{"device":{"devices":["<calculator>"],"component":"main","capability":"strc.sequences","attribute":"varA","trigger":"Always"}}
      },
      "then":[{"command":{
        "devices":["<text>"],
        "commands":[{
          "component":"main",
          "capability":"strc.composer",
          "command":"renderText",
          "arguments":[
            {"string":"varF"}, {"string":"totalText"}, {"string":"none"},
            {"string":"합계"}, {"string":"합계 {{w:0}} W"},
            {"map":{"w":{"device":{"devices":["<calculator>"],"component":"main","capability":"strc.numbers","attribute":"varA","trigger":"Never"}}}}
          ]
        }]
      }}]
    }}
  ]
}
```

1번에서 전력계 **세 대 중 하나라도 값이 변하면** 합계를 갱신하려면 계산을 시작하는 `if` 안에 아래 조건을 넣는다. `then`에서 1번의 인자 배열로 `compute`를 호출한다. 트리거마다 고유한 `changes.id`를 주고, Map 안에서 값을 읽을 때는 `Never`를 유지한다.

<!-- example:either -->
```json
{"or":[
  {"changes":{"id":"meterA","operand":{"device":{"devices":["<meterA>"],"component":"main","capability":"powerMeter","attribute":"power","trigger":"Always"}}}},
  {"changes":{"id":"meterB","operand":{"device":{"devices":["<meterB>"],"component":"main","capability":"powerMeter","attribute":"power","trigger":"Always"}}}},
  {"changes":{"id":"meterC","operand":{"device":{"devices":["<meterC>"],"component":"main","capability":"powerMeter","attribute":"power","trigger":"Always"}}}}
]}
```

##### 6. 숫자를 다른 기기의 명령에 직접 전달하기

내장 가이드의 `numberToCommand`다. 별도의 Rule에서 `formula`로 `varG`에 `int(x)`를 기록한다. 수신 명령이 정수를 요구하면 **`strc.integers`에서 읽는다.** 일반 숫자 `25.0`은 값이 같아도 정수 명령에서 거절될 수 있다. 음량을 기록하는 Rule이 0~100 범위를 확인한다.

<!-- example:volume -->
```json
{
  "name":"안내 음량 적용",
  "actions":[
    {"if":{
      "changes":{
        "id":"volume",
        "operand":{"device":{"devices":["<calculator>"],"component":"main","capability":"strc.sequences","attribute":"varG","trigger":"Always"}}
      },
      "then":[{"command":{
        "devices":["<speaker>"],
        "commands":[{
          "component":"main",
          "capability":"audioVolume",
          "command":"setVolume",
          "arguments":[
            {"device":{"devices":["<calculator>"],"component":"main","capability":"strc.integers","attribute":"varG","trigger":"Never"}}
          ]
        }]
      }}]
    }}
  ]
}
```

예를 들어 `varG`가 25로 갱신되면 스피커 명령 인자는 숫자 25다. 첫 쓰기 전에는 완료 순번이 발생하지 않으므로 이 Rule은 음량을 바꾸지 않는다. 0도 유효한 음량이므로 `값 > 0`을 모든 변수의 초기화 확인 조건으로 쓰면 안 된다.

##### 7. 저장한 변수를 나중에 다시 사용하기

5·6번은 새 결과가 생성될 때 실행된다. **저장과 복원은 독립된 Rule로 작성할 수 있다.** 숫자는 `formula`의 수식 `x`로 입력값을 그대로 저장한다. 나중에 복원을 요청하는 이벤트가 오면 아래 조건을 확인하고 저장값을 바로 읽는다. 다시 계산하거나 다음 생성 순번을 기다릴 필요가 없다.

**숫자 확인** · 내장 가이드의 `bindingCheck`는 `if` 안에 넣는 조건이다. 1번에서 저장한 작업대 전력 합계를 읽으려면 계산기 `strc.calculator`의 `bindings`에서 `$.value.varA.state`를 **저장 명령의 키** `deskLoad`와 비교한다. 자녀 등록 키 `variableKey`와 구분한다.

<!-- example:guard -->
```json
{
  "equals":{
    "left":{"device":{"devices":["<calculator>"],"component":"main","capability":"strc.calculator","attribute":"bindings","trigger":"Never","path":"$.value.varA.state"}},
    "right":{"string":"deskLoad"}
  }
}
```

참이면 `then` 안에서 같은 계산기의 `strc.numbers.varA`를 `Never`로 읽는다. `else`를 생략해 미배정 또는 오류일 때 건너뛴다.

| 실행 시점의 `bindings` | 처리 |
|---|---|
| `{}` 또는 다른 슬롯만 있음 | 건너뜀 |
| 다른 키 또는 `!stale`, `!uncertain`, `!not_number` 등 | 이전 결과가 남아 있어도 건너뜀 |
| `state`가 `deskLoad` | 저장된 값이 0이어도 사용 |

**문구 재사용** · 내장 가이드의 `reuseText`는 확인용 스위치 `<request>`를 켤 때 5번에서 마지막으로 만든 합계 문장을 읽는 별도 Rule이다. 같은 스위치를 껐다 다시 켜면 새 계산 없이 저장된 문장을 다시 들을 수 있다. 스위치를 켜 둔 채 합계만 바뀌면 방송하지 않는다.

<!-- example:reuse -->
```json
{
  "name":"합계 다시 듣기",
  "actions":[{"if":{
    "changes":{
      "id":"ask",
      "equals":{
        "left":{"device":{"devices":["<request>"],"component":"main","capability":"switch","attribute":"switch","trigger":"Always"}},
        "right":{"string":"on"}
      }
    },
    "then":[{"if":{
      "equals":{
        "left":{"device":{"devices":["<text>"],"component":"main","capability":"strc.composer","attribute":"bindings","trigger":"Never","path":"$.value.varF.state"}},
        "right":{"string":"totalText"}
      },
      "then":[{"command":{
        "devices":["<speaker>"],
        "commands":[{
          "component":"main",
          "capability":"speechSynthesis",
          "command":"speak",
          "arguments":[
            {"device":{"devices":["<text>"],"component":"main","capability":"strc.messages","attribute":"varF","trigger":"Never"}}
          ]
        }]
      }}]
    }}]
  }}]
}
```

문구는 `strc.composer`의 `bindings`에서 `state`를 한 번 확인하고 `strc.messages`에서 읽는다. 5번에서 저장한 `varF`를 경로와 결과에 그대로 쓴다. 확인용 스위치에만 `Always`를 지정한다. `bindings`와 결과는 `Never`로 두어 스스로 Rule을 시작하지 않게 한다.


#### 재시작과 값 복원

변수마다 마지막 정상값 한 건을 자녀 기기에 저장한다. 숫자·정수·불리언·문장·제목과 본문에 같은 정책을 적용한다. 복원 시 키, 형식, 갱신 시각과 순번을 유지한다. 결과와 순번을 다시 발행하지 않으므로 새 계산이나 문구 생성을 기다리는 Rule은 다음 갱신까지 기다린다. 센서의 최신 측정값이 필요하면 센서 갱신 시점에 다시 계산한다.

기존 1.1 설치판에서 처음 업데이트할 때는 허브에 남은 정상 배정의 키·형식·순번과 결과를 대조한다. 확인된 값은 이어받지만 기존 기록에 없는 시각은 ‘확인 불가’로 표시한다. 확인이 어려운 슬롯은 다음 정상 갱신 전까지 사용하지 않는다. 오류가 발생하더라도 이전 정상값을 새 결과로 취급하지 않는다.

반납하면 해당 슬롯의 저장 결과와 갱신 시각을 지운다. SmartThings 속성 이력은 별도로 남을 수 있다. [Edge의 영구 저장소](https://developer.smartthings.com/docs/edge-device-drivers/device.html)는 주기적으로 기록하므로 갑작스러운 정전 직전의 변경은 유실될 수 있다.

#### 값 읽기와 관리

- **내용이 바뀔 때만** 실행하려면 결과 속성 변화를 감지한다. **같은 값이 반복돼도** 실행하려면 같은 자녀·같은 글자의 순번 속성만 `changes.operand`로 감지하고 결과를 `Never`로 읽는다. 순번은 생성 횟수의 변화를 알리는 신호다. 결과는 최신 한 건만 남으므로 연속 실행 사이의 모든 값이 보관되지는 않는다.
- `state`는 정상일 때 변수 키, 오류일 때 `!`로 시작하는 코드다. 오류가 있어도 슬롯이 비지 않는다. 반납할 키를 모르면 현황판에서 확인한다.
- 같은 용도라면 여러 Rule이 갱신해도 된다. 예를 들어 두 버튼이 같은 목표 음량을 저장하면 마지막 값만 남는다. 각 결과를 나중에 개별적으로 사용하려면 별도 슬롯을 쓴다.
- 기존 슬롯의 키, 결과 형식 또는 단위가 달라지거나 같은 자녀의 다른 슬롯에서 키를 중복 사용하면 `conflict`가 발생한다. 다른 용도로 바꿀 때는 참조를 정리하고 `releaseSlot(slot,key)`으로 반납한 뒤 새 키를 쓴다. 반납은 수동 관리용이다. 해제 후에도 속성 이력이 남을 수 있다.

#### 기존 Rule 전환

1. 기존 자동화에서 `bindings`의 이전 키·상태 경로, 표시 설정 명령 및 부모 변수 목록을 참조하는지 확인한다.
2. 같은 자녀·같은 슬롯의 키와 정상 상태를 함께 비교하던 조건은 `state == 기대 키` 한 번으로 교체한다. 값 범위, 시간과 트리거는 유지한다. 기존 Rule이 상태만 보거나 오류를 검사한다면 용도에 맞게 따로 고친다.
3. 최종 Capability와 드라이버를 적용한다. 허브별로 자녀 기기의 실제 `bindings`에서 대상 슬롯의 `state`가 기대 키인지 확인한다. 드라이버 버전과 가이드가 갱신돼도 허브가 이전 Capability 정의를 쓰면 새 상태 발행에 실패할 수 있다. 이때는 [정의 전파 시간](https://community.smartthings.com/t/when-modified-custom-capabilities-are-updated-on-the-hub/245005/16)을 고려해 다시 확인한다.
4. 승인받은 Rule을 같은 ID로 갱신하고 저장 결과와 실행 위치를 확인한다. 기존 두 경로는 함께 발행하지 않으므로 전환 중에는 해당 동작이 잠시 생략될 수 있다.
