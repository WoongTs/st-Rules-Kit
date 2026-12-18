# Rules Kit

[English](#english) · 🚀 [설치](#3-설치하기) · [첫 자동화](#4-에이전트에게-부탁하기) · 🤖 [에이전트 가이드](docs/agent-guide.md)

> <strong>SmartThings Rules API로 만드는 자동화에 변수, 수식, 동적 문구 생성을 더하세요.</strong>

Rules Kit은 AI 에이전트가 더 다양한 SmartThings 자동화를 작성할 수 있도록 연산과 저장 기능을 제공하는 Edge 드라이버입니다.

원하는 자동화를 말로 설명하면 AI 에이전트가 <strong>SmartThings Rules API</strong>에 맞춰 Rule을 작성합니다. 완성된 Rule을 저장하면 AI와의 대화를 끝내도 SmartThings가 알아서 실행합니다.

## 1. 이런 자동화를 만들어 달라고 해 보세요

🔊 <strong>“습도 안내 스위치를 켜거나 끌 때마다 우리 집 평균 습도와 가장 높은 습도를 방송하는 자동화를 만들어 줘.”</strong><br>
거실 45%, 침실 55%, 욕실 65%라면 “우리 집 평균 습도는 55%이며, 가장 습한 곳은 65%입니다”라고 방송합니다.

💡 <strong>“영화 모드를 켤 때 조명 밝기를 기억했다가 영화 모드를 끄면 원래 밝기로 복원하는 자동화를 만들어 줘.”</strong><br>
오늘은 65%, 내일은 30%. 영화를 볼 때마다 조명 밝기가 달라도 영화 모드를 끄면 **켜기 직전의 밝기**로 돌아갑니다.

🌡️ <strong>“가장 더운 방과 서늘한 방의 온도가 3도 이상 차이 나면 팬을 켜는 자동화를 만들어 줘.”</strong><br>
세 방이 27°C, 25°C, 23°C라면 온도 차가 4°C이므로 팬이 켜집니다. **어느 방이 가장 덥고 서늘한지는 매번 달라도 됩니다.**

<details>
<summary>🌡️ 세 방의 온도 차는 어떻게 구하나요?</summary>

세 방의 온도를 `a`, `b`, `c`로 전달하면 RK Calc가 가장 높은 온도에서 가장 낮은 온도를 뺍니다.

```text
max(a,b,c) - min(a,b,c)
```

Rule은 이 값이 3°C 이상이면 팬을 켭니다. 2.9°C일 때는 팬을 켜지 않고, 정확히 3°C일 때부터 켭니다.

</details>

📺 <strong>“거실 조도에 따라 TV 뒤 간접조명 밝기를 자동으로 조절해 줘.”</strong><br>
예를 들어 거실이 어두울 때는 8%, 조금 밝아지면 14%, 더 밝아지면 30%. 수식 하나로 밝기를 계산하니 **조도 구간마다 자동화를 만들 필요가 없습니다.**

<details>
<summary>💡 조도에 따라 밝기를 어떻게 계산하나요?</summary>

조도가 바뀌면 첫 번째 Rule이 센서 측정값을 `lux`로 RK Calc에 전달합니다. 아래 수식은 8%에서 시작해 조도가 20 lux 높아질 때마다 밝기를 1%p씩 올립니다. 밝기는 최대 100%로 제한하고 정수로 반올림합니다.

```text
int(clamp(8 + lux / 20, 8, 100))
```

| 거실 조도 | TV 간접조명 밝기 |
| ---: | ---: |
| 1 lux | 8% |
| 23 lux | 9% |
| 75 lux | 12% |
| 127 lux | 14% |
| 220 lux | 19% |
| 440 lux | 30% |

계산이 끝나면 두 번째 Rule이 결과를 조명에 적용합니다. 집에 맞게 최소 밝기와 조도에 따른 변화 폭을 조정할 수 있습니다.

</details>

## 2. 가장 습한 방은 어디일까요?

앞에서 만든 습도 안내 자동화를 조금 더 발전시켜 볼까요?

<strong>“가장 습한 방의 이름도 함께 방송하도록 Rule을 수정해 줘.”</strong>

각 센서가 어느 방에 있는지 알려 주면, 습도 안내 스위치를 조작할 때마다 이런 안내를 들을 수 있습니다.

> 🔊 <strong>“우리 집 평균 습도는 55%이며, 가장 습한 곳은 65%를 기록한 욕실입니다.”</strong>

이 안내에는 <strong>RK Text 한 대와 변수 한 칸</strong>이면 충분합니다. 문장을 만들면서 평균까지 계산하므로 중간 결과를 따로 저장할 필요가 없습니다.

<details>
<summary>이 자동화가 어떻게 동작할 수 있나요?</summary>

<p align="center">
  <img src="docs/images/rules-kit-humidity-ko.png" width="350" alt="습도 안내 스위치를 켜거나 끄면 Rule 1이 거실 45%, 침실 55%, 욕실 65%를 비교합니다. RK Text가 평균 55%와 가장 습한 욕실을 안내하는 문장을 만들면 Rule 2가 스피커로 한 번 방송합니다.">
</p>

첫 번째 Rule은 가장 습한 방에 맞는 문장 서식을 골라 세 방의 습도와 함께 RK Text에 보냅니다. 욕실이 가장 습하다면 아래 두 자리에 각각 세 방의 평균과 욕실 습도가 들어갑니다.

> 우리 집 평균 습도는 `{{mean(living,bedroom,bathroom):0}}`%이며, 가장 습한 곳은 `{{bathroom:0}}`%를 기록한 욕실입니다.

문장이 완성되면 두 번째 Rule이 스피커로 한 번 읽어 줍니다. 습도만 바뀔 때는 조용합니다.

**다음번에는 침실이 가장 습하다면?**

| 안내 요청 | 거실 | 침실 | 욕실 | 평균 | 가장 습한 방 |
| --- | ---: | ---: | ---: | ---: | --- |
| 첫 번째 | 45% | 55% | **65%** | 55% | 욕실 |
| 두 번째 | 45% | **70%** | 65% | 60% | 침실 |

> 🔊 **“우리 집 평균 습도는 60%이며, 가장 습한 곳은 70%를 기록한 침실입니다.”**

안내가 끝난 뒤 스위치를 다시 조작하면 습도가 그대로여도 한 번 더 들을 수 있습니다.

[두 Rule과 방별 문장 서식 보기](docs/agent-guide.md#8-write-and-save-rules)

</details>

<details>
<summary>⚙️ 부모와 자녀 기기, 변수는 어떤 역할을 하나요?</summary>

- <strong>Rules Kit</strong>은 부모 기기입니다. 자녀 기기를 추가하고 연결 상태와 변수 현황판 주소를 확인할 수 있습니다.
- <strong>RK Calc</strong>는 숫자를 기억하고 합계·평균·최솟값·최댓값을 계산합니다. [수식](docs/usage.md#수식-함수)으로 값을 비교할 수도 있습니다.
- <strong>RK Text</strong>는 문구 안에서 수식을 계산하고 기기 값을 한 문장 또는 제목과 본문으로 조합합니다.

자녀 한 대마다 변수 20개(`varA`~`varT`)를 쓸 수 있습니다. 각 변수에는 마지막 정상값 한 건을 보관합니다. RK Calc 1과 RK Calc 2에 있는 `varA`는 서로 독립적입니다.

언제 어떤 값을 읽을지는 Rule이 정합니다. 자녀는 명령을 받을 때마다 허브에서 한 번씩 처리합니다. [Rule 전체가 허브에서 실행되려면](https://developer.smartthings.com/docs/automations/rules) 관련 기기 기능과 서비스가 모두 로컬 실행을 지원해야 합니다. 그렇지 않으면 해당 Rule은 클라우드에서 실행됩니다.

</details>

---

## 3. 설치하기

**준비물**

- SmartThings Edge를 지원하는 허브와 SmartThings 앱
- [Rules Kit 설치용 WoongT 채널 초대 링크](https://bestow-regional.api.smartthings.com/invite/wvjJz49AaNjk)
- [SmartThings CLI](https://developer.smartthings.com/docs/sdks/cli)를 실행할 수 있는 AI 에이전트 · [처음이라면 여기부터](#4-에이전트에게-부탁하기)

> 💡 AI 에이전트는 자동화를 작성하거나 수정할 때만 필요합니다. 방 습도를 알려 줄 때마다 토큰이나 크레딧을 쓸 필요는 없어요.

<details>
<summary>📌 1.0 사용자라면 업데이트 전에 기존 Rule과 저장값을 확인하세요</summary>

기기 ID는 유지되지만 예전 값은 새 변수에 복사되지 않습니다. 기존 Rule의 명령과 결과 참조도 바꿔야 합니다. [업데이트 시 달라지는 점](docs/usage.md#10에서-업그레이드)과 [기존 Rule 전환 순서](docs/usage.md#기존-rule-전환)를 먼저 확인하세요.

</details>

### 3-1 · 채널 가입

[WoongT Edge Driver Channel 초대장](https://bestow-regional.api.smartthings.com/invite/wvjJz49AaNjk)을 열고 삼성 계정으로 로그인합니다. `Accept`를 누르고 대상 허브에서 `Enroll`을 선택하면 `Available Drivers`가 보입니다.

이미 가입했다면 같은 링크에서 허브를 선택하고 [드라이버 설치](#3-2--드라이버-설치)로 넘어가세요. 자세한 가입 방법은 [SmartThings 공유 채널 안내](https://developer.smartthings.com/docs/devices/hub-connected/enroll-in-a-shared-channel)를 참고하세요.

### 3-2 · 드라이버 설치

`Available Drivers`에서 `Rules Kit`을 찾아 `Install`을 누릅니다. 채널 가입만으로는 드라이버가 설치되지 않습니다.

### 3-3 · 부모 기기 추가

SmartThings 앱에서 허브가 있는 장소를 선택하고 `기기 추가 → 주변 기기 검색`을 실행합니다. 기기 목록에 `Rules Kit`이 나타납니다.

### 3-4 · 자녀 기기 추가

앞에서 본 습도 안내에는 문구 생성기 한 대면 됩니다. `Rules Kit` 화면에서 `문구 생성기 추가`를 눌러 `RK Text 1`을 만드세요.

| 자녀 기기 | 이런 경우에 사용하세요 | 추가 버튼 |
| --- | --- | --- |
| 🔢 **RK Calc** | 영화 모드 직전의 조명 밝기를 기억하거나 두 방의 온도 차이를 계산할 때 | `계산기 추가` |
| 📝 **RK Text** | 여러 방의 습도를 받아 평균과 가장 습한 방을 한 문장으로 안내할 때 | `문구 생성기 추가` |

> 💡 자녀 기기 한 대에 **변수 20개**를 쓸 수 있습니다. 이미 자녀 기기가 있다면 `변수 현황판`에서 빈 변수를 확인하세요. 자동화를 만들 때마다 기기를 추가할 필요는 없습니다.

## 4. 에이전트에게 부탁하기

<details>
<summary>💡 <strong>AI 에이전트나 CLI가 처음이신가요?</strong></summary>

Codex, Claude Code, Gemini CLI처럼 내 컴퓨터에서 명령을 실행할 수 있는 에이전트라면 우리 집 기기를 찾고, 내 승인을 받아 자동화를 SmartThings에 저장할 수 있습니다.

> CLI 설치 없이 ChatGPT나 Claude 채팅창에서 자동화를 만들고 싶다면 [SmartThings Rules Copilot(STRC)](https://github.com/WoongTs/st-rules-copilot)도 사용할 수 있습니다.

#### 우리 집 SmartThings 연결하기

[SmartThings CLI](https://developer.smartthings.com/docs/sdks/cli)는 컴퓨터에서 SmartThings 기기와 자동화를 관리하는 공식 도구입니다. 설치부터 에이전트에게 부탁해 보세요.

```text
내 컴퓨터에 SmartThings CLI가 설치되어 있는지 확인해 줘.
없다면 공식 설치 방법을 확인하고 설치를 도와줘.
```

설치가 끝났다면 우리 집 기기를 조회해 보세요.

```text
SmartThings CLI로 우리 집에 등록된 기기를 방별로 정리해서 보여 줘.
기기나 자동화는 변경하지 마.
```

브라우저에 로그인 화면이 나타나면 삼성 계정으로 직접 로그인하세요. 비밀번호, 인증 코드, 토큰은 채팅에 입력하지 마세요.

**우리 집 기기 목록이 보이면 연결이 끝났습니다.**

#### 자동화 작성을 맡기기 전에

어떤 기기를 사용할지, 언제 저장하고 시험할지 미리 정해 두면 좋습니다.

```text
어떤 기기를 써야 할지 확실하지 않으면 먼저 물어봐 줘.
저장하기 전에 자동화가 어떻게 동작할지 설명해 줘.
저장할 때와 실제 기기로 시험할 때 각각 내 승인을 받아 줘.
```

</details>

### 4-1 · Rules Kit 소개하기

[SmartThings CLI](https://developer.smartthings.com/docs/sdks/cli)를 실행할 수 있는 AI 에이전트를 준비하세요. 드라이버 소스를 내려받거나 별도의 플러그인을 설치할 필요는 없습니다.

<sub>6.2 Sol 또는 5.5 소넷 수준 이상의 AI 에이전트를 권장합니다.</sub>

아래 가이드의 링크 주소를 복사해 에이전트에게 건네주세요. 링크를 열 수 없다면 가이드 파일을 첨부해 주세요.

📖 **[Rules Kit Agent Guide](docs/agent-guide.md)**

```text
이 가이드를 읽고 SmartThings CLI로 우리 집에 설치된 Rules Kit을 찾아 줘.
어떤 기능을 쓸 수 있는지, 빈 변수가 몇 개 남았는지 확인해 줘.
아직 기기나 자동화는 변경하지 마.
```

처음 연결할 때 브라우저에 로그인 화면이 나타나면 삼성 계정으로 직접 로그인하세요. 비밀번호, 인증 코드, 토큰은 채팅에 입력하지 마세요.

공개 가이드에는 기기를 찾는 방법부터 여러 기기의 값을 조합하는 수식, 완성된 Rule 예제와 동작 검증 절차까지 담겨 있습니다. 에이전트는 이를 참고해 우리 집 기기에 맞는 자동화를 설계합니다.

<details>
<summary>💡 가이드 링크를 주지 않아도 될까요?</summary>

네. Rules Kit은 **Edge 드라이버의 Capability에 AI 에이전트용 사용 설명서를 내장**하고 있습니다. 링크 없이도 이렇게 요청할 수 있어요.

```text
우리 집에 설치된 Rules Kit 기기를 찾아서
부모와 자녀 기기에 내장된 AI용 가이드를 읽어 봐.
아직 기기나 자동화는 변경하지 마.
```

에이전트는 SmartThings CLI로 설치된 기기에서 직접 사용법을 읽을 수 있습니다.

| 기기 | 내장 가이드에서 확인할 수 있는 내용 |
| --- | --- |
| Rules Kit | 기기 구성, 변수 관리, 자동화 실행 방식 |
| RK Calc | 지원하는 연산, 수식 문법, 계산 결과 활용 예제 |
| RK Text | 문장 템플릿 문법, 동적 문구 생성과 스피커 연결 예제 |

직접 테스트해 보니 에이전트가 내장 가이드만 읽고도 Rule을 잘 작성했습니다. 웬만한 자동화는 이렇게 시작해도 충분할 거예요.

[내장 가이드와 Capability 자세히 보기](docs/usage.md#ai용-가이드-조회)

</details>

### 4-2 · 첫 자동화 만들기

앞에서 살펴본 습도 안내를 만들어 볼까요? 기기 이름은 우리 집에서 사용하는 이름으로 바꿔 주세요.

```text
SmartThings Rules API로 다음 자동화를 작성해 줘.

습도 안내 스위치를 켜거나 끌 때마다
거실, 침실, 욕실의 평균 습도와 가장 습한 방의 이름,
그 방의 습도를 거실 스피커로 한 번씩 알려 줘.

저장하기 전에 어떻게 동작할지 먼저 보여 줘.
저장할 때와 실제 기기로 시험할 때 각각 내 승인을 받아 줘.
```

에이전트가 제안한 기기와 자동화 초안을 확인한 뒤 저장을 승인하세요. 이제 습도 안내 스위치를 조작해 보세요.

> 🔊 **“우리 집 평균 습도는 55%이며, 가장 습한 곳은 65%를 기록한 욕실입니다.”**

#### 평균보다 얼마나 더 습할까요?

에이전트에게 한마디만 더 해 보세요.

<strong>“평균보다 얼마나 더 습한지도 방송하도록 Rule을 수정해 줘.”</strong>

> 🔊 **“우리 집 평균 습도는 55%입니다. 욕실은 65%로 평균보다 10%p 높습니다.”**

계산기를 추가하거나 새 변수를 만들 필요도 없습니다. 기존 문장 템플릿에 수식 하나를 더하면 됩니다.

<details>
<summary>2장의 습도 안내 예제와 똑같이 만들고 싶다면</summary>

[에이전트 가이드](docs/agent-guide.md)와 함께 아래 요청문을 보내세요.

```text
함께 보낸 Rules Kit 가이드를 읽고 SmartThings CLI로 기기를 확인한 뒤
SmartThings Rules API에 맞춰 다음 자동화의 초안을 작성해 줘.

내가 ‘습도 안내 스위치’를 켜거나 끌 때마다 거실, 침실, 욕실의 습도를 비교해서
평균 습도와 가장 습한 방의 이름, 그 방의 습도를 거실 스피커로 한 번만 알려 줘.
거실 45%, 침실 55%, 욕실 65%라면 이렇게 읽어 줘.
“우리 집 평균 습도는 55%이며, 가장 습한 곳은 65%를 기록한 욕실입니다.”

최고 습도가 같으면 거실, 침실, 욕실 순으로 먼저 일치하는 한 곳만 말해 줘.
세 값 중 하나라도 빠지면 방송을 건너뛰어 줘.
습도만 변할 때는 조용히 있고, 안내가 끝난 뒤 스위치를 다시 조작하면 값이 같아도 알려 줘.

어떤 기기인지 모호하면 먼저 물어봐 줘.
사용할 기기와 RK Text 변수 하나, 두 Rule이 어떻게 동작할지 보여 줘.
저장하기 전과 실제 기기로 시험하기 전에 각각 내 승인을 받아 줘.
```

설치된 RK Text의 내장 가이드에서 `templateSyntax`에 `{{mean(` 예시가 있는지 확인해 달라고 하세요. 지원 여부를 확인할 수 없다면 초안까지만 작성하세요.

</details>

<details>
<summary>저장 후 확인할 세 가지 동작</summary>

초안을 검토하고 저장과 시험을 승인한 뒤, 스피커가 어떻게 반응하는지 확인하세요.

1. 꺼져 있던 스위치를 켜면 평균 습도와 가장 습한 방의 이름, 그 방의 습도를 한 번 읽습니다.
2. 안내가 끝난 뒤 스위치를 끄면 습도가 그대로여도 한 번 더 읽습니다.
3. 스위치를 조작하지 않고 습도만 바뀌면 추가 안내가 없습니다.

</details>

<details>
<summary>습도값이 없거나 0%이면 어떻게 되나요?</summary>

[습도 안내 예제](docs/agent-guide.md#8-write-and-save-rules)는 세 방의 습도가 모두 필요합니다. 한 곳이라도 값이 없으면 방송을 건너뜁니다. <strong>0%는 유효한 값</strong>이므로 평균에 포함합니다.

</details>

## 5. 변수 현황판

RK Calc 한 대에 20개, RK Text 한 대에 20개. 두 대만 있어도 벌써 **40개의 변수**를 사용할 수 있습니다. 더 필요하다면 자녀 기기를 추가할 때마다 20개씩 늘어납니다.

그런데 이 많은 변수에 어떤 값이 저장되어 있고, 어느 자동화에서 사용하고 있는지 어떻게 알 수 있을까요?

<picture>
  <source media="(max-width: 600px)" srcset="docs/images/rules-kit-dashboard-ko-mobile.png">
  <img alt="RK Calc에 저장된 영화 모드 이전 밝기 65%, 방 사이 온도 차이 4°C, TV 간접조명 밝기 19%와 RK Text의 습도 안내 문장" src="docs/images/rules-kit-dashboard-ko.png">
</picture>

영화를 보기 전 거실 조명의 밝기부터 방금 스피커가 읽어 준 안내 문장까지, Rules Kit이 기억하고 있는 값을 한눈에 확인할 수 있습니다.

변수를 선택하면 전체 내용과 마지막으로 갱신된 시각이 표시됩니다. 오류가 발생한 변수는 `확인 필요`에서 모아 볼 수 있습니다.

### 5-1 · 현황판 열기

SmartThings 앱에서 `Rules Kit` 기기를 열고 `변수 현황판` 카드에 표시된 주소를 포트 번호까지 브라우저에 입력하세요.

허브와 같은 네트워크에 연결된 스마트폰이나 PC에서 사용할 수 있습니다. 최신 결과를 보려면 `새로고침`을 누르세요.

> 💡 별도의 서버를 구축하거나 앱을 설치할 필요는 없습니다. 현황판도 SmartThings 허브에서 실행됩니다.

> ⚠️ **인증 없이 변수를 조회하고 반납할 수 있습니다.** 신뢰하는 사설망에서만 사용하고 외부에 포트를 열지 마세요.

### 5-2 · 이 변수, 비워도 괜찮을까요?

자동화를 정리하다가 더 이상 쓰지 않는 것 같은 변수를 발견했습니다. 혹시 다른 자동화에서 여전히 사용하고 있지는 않을까요?

확인하려고 수십 개의 Rule을 하나씩 열어볼 필요는 없습니다.

<picture>
  <source media="(max-width: 600px)" srcset="docs/images/rules-kit-dashboard-rules-ko-mobile.png">
  <img alt="우리 집 습도 안내 변수에 연결된 두 Rule. ‘우리 집 습도 안내 문장 만들기’가 문장을 저장하고 ‘거실 스피커로 습도 안내하기’가 읽어 갑니다." src="docs/images/rules-kit-dashboard-rules-ko.png">
</picture>

현황판에서 `Rules`를 조회하면 **어떤 Rule이 값을 저장하고 어떤 Rule이 그 값을 읽어 가는지** 변수별로 확인할 수 있습니다.

앞에서 만든 습도 안내도 하나의 변수에 두 개의 Rule이 연결되어 있습니다. 안내 문장을 저장하는 Rule과 그 문장을 읽어 스피커로 전달하는 Rule이죠.

여러 Rule이 같은 변수에 값을 저장하면 해당 Rule의 이름과 개수가 표시됩니다. 변수의 키, 형식, 단위 중 하나라도 서로 다르면 충돌로 표시됩니다.

<details>
<summary>연결된 Rule은 어떻게 조회하나요?</summary>

변수에 저장된 값은 토큰 없이 볼 수 있습니다. 연결된 Rule까지 확인하려면 개인 액세스 토큰(PAT)이 필요합니다.

1. 현황판에서 `Rules` → `PAT 발급`을 선택합니다.
2. 장치와 Rules의 읽기 권한만 선택해 토큰을 발급받습니다.
3. 발급받은 토큰을 현황판에 입력하고 `조회`를 누릅니다.

브라우저는 토큰을 SmartThings HTTPS API로만 전송하며 저장하지 않습니다. 현황판을 새로고침하면 조회 결과가 사라집니다.

</details>

<details>
<summary>사용하지 않는 변수를 다시 쓸 수 있나요?</summary>

먼저 연결된 Rule을 확인하세요. 현황판에 연결된 Rule이 보이지 않아도 SmartThings 앱에서 만든 루틴과 작성 중인 초안은 별도로 확인해야 합니다.

사용하는 자동화가 없다면 변수 행을 펼쳐 `반납`을 누르세요. 자녀 기기와 변수, 현재 값을 확인한 뒤 반납을 확정하면 **저장된 값이 지워지고** 다른 자동화에서 해당 슬롯을 쓸 수 있습니다.

반납에는 토큰이 필요하지 않습니다. 반납은 자동화에 넣지 말고 현황판에서 직접 진행하세요.

</details>

## 6. 개발자와 에이전트를 위한 문서

Rules Kit은 SmartThings Rules API의 `map`을 활용해 여러 기기의 값을 하나의 명령으로 Edge 드라이버에 전달합니다.

세 방의 평균 습도를 계산하기 위해 센서마다 변수를 만들거나, 각각의 값이 갱신될 때까지 기다릴 필요가 없습니다. Rule이 실행될 때 필요한 값을 한 번에 전달하고, Edge 드라이버가 허브에서 계산합니다.

<details>
<summary>🔍 세 방의 습도를 하나의 명령으로 전달하는 방법</summary>

앞에서 살펴본 습도 안내 자동화에서 욕실의 습도가 가장 높은 경우입니다.

첫 번째 Rule은 RK Text의 `renderText` 명령을 호출하면서 마지막 인자에 다음과 같은 `map`을 전달합니다.

```json
{
  "map": {
    "living": {
      "device": {
        "devices": ["<living>"],
        "component": "main",
        "capability": "relativeHumidityMeasurement",
        "attribute": "humidity",
        "trigger": "Never"
      }
    },
    "bedroom": {
      "device": {
        "devices": ["<bedroom>"],
        "component": "main",
        "capability": "relativeHumidityMeasurement",
        "attribute": "humidity",
        "trigger": "Never"
      }
    },
    "bathroom": {
      "device": {
        "devices": ["<bathroom>"],
        "component": "main",
        "capability": "relativeHumidityMeasurement",
        "attribute": "humidity",
        "trigger": "Never"
      }
    }
  }
}
```

`<living>`, `<bedroom>`, `<bathroom>`에는 각 센서의 기기 ID가 들어갑니다. `trigger`를 `Never`로 지정했으므로 습도 변화 자체는 자동화를 실행하지 않습니다.

Rule이 실행되면 Edge 드라이버는 다음과 같은 입력값을 받습니다.

```json
{
  "living": 45,
  "bedroom": 55,
  "bathroom": 65
}
```

이제 각 입력 이름을 문장 템플릿에서 그대로 사용할 수 있습니다.

| 문장 템플릿 | 결과 |
| --- | ---: |
| `{{bathroom:0}}` | 65 |
| `{{mean(living,bedroom,bathroom):0}}` | 55 |
| `{{bathroom-mean(living,bedroom,bathroom):0}}` | 10 |

세 가지 결과를 하나의 문장에 넣으면 4장에서 요청했던 안내가 완성됩니다.

> 🔊 **“우리 집 평균 습도는 55%입니다. 욕실은 65%로 평균보다 10%p 높습니다.”**

세 센서의 값과 계산 중간값을 보관하기 위한 별도의 변수 없이, 완성된 문장 하나만 저장합니다.

[전체 Rule JSON과 실행 과정 보기](docs/agent-guide.md#8-write-and-save-rules)

</details>

### 문서 및 소스 코드

| 문서 | 내용 |
| --- | --- |
| 🤖 [Agent Guide](docs/agent-guide.md) | AI 에이전트를 위한 기기 탐색, Rule 작성과 검증 |
| 📖 [사용법과 예제](docs/usage.md) | 변수 관리, 수식, 문장 템플릿과 Rules API 예제 |
| 🧮 [연산 구현](docs/operations.md) | 수식 처리 방식, 연산 규격과 검증 |
| 🛠️ [빌드와 업데이트](docs/maintenance.md) | 드라이버 빌드와 업데이트 방법 |
| 📂 [Edge Driver](driver/src/) | 허브에서 실행되는 Lua 소스 코드 |
| 📂 [내장 가이드](guides/guide.mjs) | 기기가 Capability를 통해 제공하는 AI용 가이드 원본 |

<details>
<summary>로컬 빌드 및 테스트</summary>

SmartThings 계정이나 허브 없이도 소스를 빌드하고 테스트할 수 있습니다.

**개발 환경**

- Node.js 24
- Lua 5.3

Windows에서는 `lua53.exe`, 그 밖의 환경에서는 `lua`가 PATH에 있어야 합니다.

```sh
npm ci
npm run build
npm test
```

빌드가 완료되면 `dist/`에 Edge 드라이버 패키지와 Capability, 표시 정의, 번역 및 내장 가이드가 생성됩니다.

Microsoft Edge가 설치된 환경에서는 변수 현황판도 테스트할 수 있습니다.

```sh
npm run test:dashboard
```

공개 저장소의 [등록 설정](driver/registration.json)은 로컬 빌드용 예시입니다. 직접 배포하려면 [빌드와 업데이트 안내](docs/maintenance.md)를 참고하세요.

</details>

### License

Copyright © 2026 WoongTs<br>
Licensed under the [Apache License 2.0](LICENSE).

---

## English

[한국어](#rules-kit) · 🚀 [Install](#3-install-rules-kit) · [First automation](#4-build-your-first-automation) · 🤖 [Agent guide](docs/agent-guide.md)

> **Add variables, formulas, and dynamic messages to automations built with the SmartThings Rules API.**

Rules Kit is a SmartThings Edge driver that lets automations remember device settings, calculate values, and turn sensor readings into messages.

Describe the automation you want, and your AI agent writes the Rules for the **SmartThings Rules API**. Once you save them, SmartThings runs the automation whenever its trigger fires, even after you close the chat.

### 1. Automations to ask your agent to build

🔊 **“Create an automation that announces the average humidity at home and the highest reading whenever I turn the Humidity Report switch on or off.”**<br>
With the living room at 45%, the bedroom at 55%, and the bathroom at 65%, you’ll hear “The average humidity at home is 55%. The highest reading is 65%.”

💡 **“Create an automation that remembers the brightness of the lights when I turn on movie mode and restores it when I turn movie mode off.”**<br>
Start at 65% tonight and 30% tomorrow. Each time you turn movie mode off, the lights return to **the brightness they had just before you turned it on**.

🌡️ **“Build an automation that turns on the fan when the warmest room is at least 3°C warmer than the coolest room.”**<br>
With readings of 27°C, 25°C, and 23°C, the temperature difference is 4°C, so the fan turns on. **The warmest and coolest rooms can change throughout the day.**

<details>
<summary>🌡️ How do you find the temperature difference across three rooms?</summary>

Pass the three temperatures to RK Calc as `a`, `b`, and `c`. This formula subtracts the lowest reading from the highest.

```text
max(a,b,c) - min(a,b,c)
```

The Rule turns the fan on when the difference reaches 3°C. A gap of 2.9°C won’t trigger it, but exactly 3°C will.

</details>

📺 **“Adjust the lights behind my TV automatically based on how bright the living room is.”**<br>
For example, the lights might start at 8% in a dark room, then rise to 14% and 30% as the room gets brighter. One formula handles the whole range, so **you don’t need a separate automation for each light level.**

<details>
<summary>💡 How does a light sensor reading translate to brightness?</summary>

When the light reading changes, the first Rule sends it to RK Calc as `lux`. This formula starts at 8% and adds one percentage point for every 20 lux. It caps brightness at 100% and rounds to the nearest whole number.

```text
int(clamp(8 + lux / 20, 8, 100))
```

| Living room illuminance | TV bias light brightness |
| ---: | ---: |
| 1 lux | 8% |
| 23 lux | 9% |
| 75 lux | 12% |
| 127 lux | 14% |
| 220 lux | 19% |
| 440 lux | 30% |

Once the calculation finishes, the second Rule sets the lights to that brightness. You can adjust the minimum brightness and how quickly it rises to suit your room.

</details>

### 2. Which room is the most humid?

Ask your agent to add one more detail to the humidity automation.

**“Update the Rule so the announcement also names the most humid room.”**

Tell your agent which sensor goes with each room. Once you save the updated Rule, you’ll hear a report like this every time you flip the Humidity Report switch.

> 🔊 **“The average humidity at home is 55%. The most humid room is the bathroom at 65%.”**

The report uses **one RK Text device and one variable**. RK Text calculates the average as it fills in the template, so you only store the finished message.

<details>
<summary>How does this automation work?</summary>

<p align="center">
  <img src="docs/images/rules-kit-humidity-en.png" width="420" alt="Toggling the switch starts Rule 1. It compares the living room (45%), bedroom (55%), and bathroom (65%). RK Text composes a report with the 55% average and the bathroom as the most humid room. Rule 2 plays it once.">
</p>

Rule 1 picks the template for the most humid room and sends it to RK Text along with all three readings. When the bathroom has the highest reading, the two expressions below give you the average and the bathroom reading.

> The average humidity at home is `{{mean(living,bedroom,bathroom):0}}`%. The most humid room is the bathroom at `{{bathroom:0}}`%.

When RK Text finishes, Rule 2 sends the message to the speaker once. The speaker stays quiet if only the humidity changes.

**What if the bedroom is the most humid next time?**

| Report | Living room | Bedroom | Bathroom | Average | Most humid room |
| --- | ---: | ---: | ---: | ---: | --- |
| First | 45% | 55% | **65%** | 55% | Bathroom |
| Second | 45% | **70%** | 65% | 60% | Bedroom |

> 🔊 **“The average humidity at home is 60%. The most humid room is the bedroom at 70%.”**

Missed the announcement? Once it finishes, flip the switch again. You’ll get another report even if the readings haven’t changed.

[See both Rules and the templates for all three rooms](docs/agent-guide.md#8-write-and-save-rules)

</details>

<details>
<summary>⚙️ How do parent devices, child devices, and variables fit together?</summary>

- **Rules Kit** is the parent device. Open it to add child devices, check their connection status, and find the dashboard URL.
- **RK Calc** stores numbers, calculates sums and averages, and finds minimum and maximum values. It can also compare values using [formulas](docs/agent-guide.md#5-calculate-values).
- **RK Text** evaluates formulas inside a template and combines readings into a message or a title and body.

Each child has 20 variable slots (`varA` through `varT`). Each slot keeps its last successful result. The two slots named `varA` on RK Calc 1 and RK Calc 2 are independent.

The Rule decides when to read the inputs. The child processes each command once on the hub. For the [entire Rule to run locally](https://developer.smartthings.com/docs/automations/rules), every device feature and service it uses must support local execution. Otherwise, SmartThings runs the Rule in the cloud.

</details>

---

### 3. Install Rules Kit

**What you’ll need**

- The SmartThings app and a hub that supports SmartThings Edge
- [WoongT channel invitation for Rules Kit](https://bestow-regional.api.smartthings.com/invite/wvjJz49AaNjk)
- An AI agent that can run the [SmartThings CLI](https://developer.smartthings.com/docs/sdks/cli) · [New to this? Start here](#4-build-your-first-automation)

> 💡 You only need the agent to write or edit the automation. You won’t spend tokens or credits every time you check the humidity.

<details>
<summary>📌 Upgrading from 1.0? Check your Rules and saved values first.</summary>

Your device IDs stay the same, but saved values don’t carry over to the new slots. You’ll also need to update the commands and result references in existing Rules. See the [upgrade notes](docs/usage.md#10에서-업그레이드) and [Rule migration steps](docs/usage.md#기존-rule-전환) in Korean.

</details>

#### 3-1 · Join the channel

Open the [WoongT Edge Driver Channel invitation](https://bestow-regional.api.smartthings.com/invite/wvjJz49AaNjk) and sign in with your Samsung account. Select `Accept`, then `Enroll` next to your hub. You should see `Available Drivers`.

If you’ve already joined, use the same link to select your hub and [install the driver](#3-2--install-the-driver). For help, see the [SmartThings guide to shared channels](https://developer.smartthings.com/docs/devices/hub-connected/enroll-in-a-shared-channel).

#### 3-2 · Install the driver

Under `Available Drivers`, find `Rules Kit` and select `Install`. Joining the channel alone won’t install the driver.

#### 3-3 · Add the parent device

In the SmartThings app, choose the location that contains your hub. Select `Add device → Scan nearby`. Look for `Rules Kit` in your device list.

#### 3-4 · Add a child device

For the humidity report, you only need one text composer. Open `Rules Kit` and tap `Add text composer` to create `RK Text 1`.

| Child device | When to use it | Button |
| --- | --- | --- |
| 🔢 **RK Calc** | Remember the brightness before movie mode or calculate the temperature difference between rooms. | `Add calculator` |
| 📝 **RK Text** | Combine several sensor readings into a spoken report with the average humidity and the name of the most humid room. | `Add text composer` |

> 💡 Each child has **20 variable slots**. Check the `Variable dashboard` for free slots before adding another device. You can use the same child for multiple automations.

### 4. Build your first automation

<details>
<summary>💡 <strong>New to AI agents or the CLI?</strong></summary>

Agents like Codex, Claude Code, and Gemini CLI can run commands on your computer, find your devices, and save Rules to SmartThings with your approval.

> To build automations in ChatGPT or Claude without installing the CLI, try [SmartThings Rules Copilot (STRC)](https://github.com/WoongTs/st-rules-copilot).

##### Connect to SmartThings

The [SmartThings CLI](https://developer.smartthings.com/docs/sdks/cli) is the official command-line tool for managing SmartThings devices and automations. Your agent can help you install it.

```text
Check whether the SmartThings CLI is installed on this computer.
If it’s missing, walk me through the official installation instructions.
```

Once it’s installed, try a read-only request.

```text
Use the SmartThings CLI to list the devices in my home, grouped by room.
Leave all devices and automations unchanged.
```

If a browser window opens, sign in with your Samsung account. Keep passwords, verification codes, and tokens out of the chat.

**Once you see your devices, you’re connected.**

##### Decide when the agent should ask for approval

```text
If you’re unsure which device to use, ask me first.
Explain what the automation will do before you save it.
Get my approval to save it and ask separately before testing it on my devices.
```

</details>

#### 4-1 · Give your agent the Rules Kit guide

Use an AI agent that can run the [SmartThings CLI](https://developer.smartthings.com/docs/sdks/cli) on your computer. There’s no need to clone this repository or install a plugin.

<sub>We recommend 6.2 Sol, Sonnet 5.5, or a model with comparable or better capabilities.</sub>

Copy the link below and send it to your agent with the prompt. If your agent can’t open links, attach the Markdown file instead.

📖 **[Rules Kit Agent Guide](docs/agent-guide.md)**

```text
Read this guide and use the SmartThings CLI to find the Rules Kit devices in my home.
Check which features they support and how many variable slots are free.
Leave my devices and automations unchanged for now.
```

If a browser window opens, sign in with your Samsung account. Keep passwords, verification codes, and tokens out of the chat.

The guide shows your agent how to find devices, combine their readings in a formula, and verify the results. It includes complete Rules the agent can adapt to your home.

<details>
<summary>💡 Can I get started without the guide link?</summary>

Yes. The Edge driver exposes a **built-in guide through SmartThings capabilities**. Try asking your agent to read it directly.

```text
Find the Rules Kit devices in my home and read the built-in guides on the
parent and child devices. Leave my devices and automations unchanged for now.
```

Using the CLI, the agent can read the instructions that ship with your installed version.

| Device | What the agent can look up |
| --- | --- |
| Rules Kit | How the devices fit together, how to manage variables, and when Rules run |
| RK Calc | Supported operations, formula syntax, and examples of using results in other commands |
| RK Text | Template syntax, dynamic messages, and examples of sending text to a speaker |

In our tests, the agent wrote working Rules using just the built-in guides. For most everyday automations, that’s a good place to start.

[See how to read the guide from device capabilities](docs/agent-guide.md#3-read-the-installed-guide)

</details>

#### 4-2 · Build a humidity report automation

Try the example from section 2. Swap in the names you use in SmartThings.

```text
Write the following automation using the SmartThings Rules API.

Whenever I turn the Humidity Report switch on or off, check the humidity
in the living room, bedroom, and bathroom. Have the living room speaker
announce the average, the most humid room, and its reading just once.

Show me how it will work. Ask before saving the automation,
then ask again before testing it on my devices.
```

Review the devices and the draft Rules before approving the save. Once you’re ready to test, flip the switch.

> 🔊 **“The average humidity at home is 55%. The most humid room is the bathroom at 65%.”**

##### How far above average is that?

Ask your agent for one more detail.

**“Update the Rule so the announcement also says how many percentage points above average that room is.”**

> 🔊 **“Average humidity is 55%. The bathroom is at 65%, 10 percentage points above average.”**

One more expression in the existing template does the math. You can keep the same variable and skip adding a calculator.

<details>
<summary>Want to reproduce the exact example from section 2?</summary>

Send this prompt along with the [agent guide](docs/agent-guide.md).

```text
Read the Rules Kit guide and use the SmartThings CLI to check my devices.
Then draft the following automation for the SmartThings Rules API.

Whenever I turn the Humidity Report switch on or off, compare the humidity
in the living room, bedroom, and bathroom. Have the living room speaker
announce the average, the most humid room, and its humidity once.
For readings of 45%, 55%, and 65%, respectively, say “The average humidity
at home is 55%. The most humid room is the bathroom at 65%.”

Break ties by checking the living room first, then the bedroom, then the bathroom.
Name only one room. Skip the report if any reading is missing.
Stay quiet when only the humidity changes. After the announcement ends,
report again if I flip the switch, even if the readings haven’t changed.

Ask me if you’re unsure which device to use. Show me the devices,
the single RK Text slot, and how the two Rules work together.
Ask before saving, then ask again before testing on my devices.
```

Ask your agent to check for a `{{mean(` example in the `templateSyntax` field of the installed RK Text guide. If it can’t confirm support for formulas in templates, stop at the draft.

</details>

<details>
<summary>Three things to check after saving</summary>

Once you’ve approved the test, try the following.

1. Turn the switch on. The speaker announces the average, the most humid room, and its reading once.
2. Wait for the announcement to finish, then turn the switch off. You should hear another report even if the readings are unchanged.
3. Leave the switch alone. A change in humidity on its own should produce no announcement.

</details>

<details>
<summary>What if a reading is missing or zero?</summary>

The [humidity example](docs/agent-guide.md#8-write-and-save-rules) skips the announcement if any of the three readings is missing. **0% is a valid reading** and counts toward the average.

</details>

### 5. Variable dashboard

One RK Calc and one RK Text give you **40 variable slots** between them. Each additional child adds 20 more.

How do you keep track of what’s in each slot and which automations use it?

<picture>
  <source media="(max-width: 600px)" srcset="docs/images/rules-kit-dashboard-en-mobile.png">
  <img alt="RK Calc shows the pre-movie brightness at 65%, a 4°C temperature gap, and TV bias lighting at 19%. RK Text shows the latest humidity report." src="docs/images/rules-kit-dashboard-en.png">
</picture>

The dashboard shows the last value each variable stored, from the brightness of your living room lights before the movie to the message your speaker just read aloud.

Expand a variable to see its full value and when it was last updated. Select `Issues` to see which variables need attention.

#### 5-1 · Open the dashboard

In the SmartThings app, open `Rules Kit` and find the URL on the `Variable dashboard` card. Enter the full address, including the port number, in a browser on a phone or computer connected to the same network as your hub.

Select `Refresh` to see the latest results.

> 💡 Your SmartThings hub serves the dashboard. There’s no extra app to install or server to set up.

> ⚠️ **Anyone who can reach the dashboard can read and release variables without signing in.** Use it only on a trusted private network. Keep the port closed to the internet.

#### 5-2 · Is it safe to release this variable?

You’re cleaning up old automations and spot a variable that looks unused. Does another Rule still depend on it?

You can check without opening dozens of Rules one by one.

<picture>
  <source media="(max-width: 600px)" srcset="docs/images/rules-kit-dashboard-rules-en-mobile.png">
  <img alt="The Humidity report variable lists two Rules. Compose the humidity report writes the message, and Announce humidity in the living room reads it." src="docs/images/rules-kit-dashboard-rules-en.png">
</picture>

Select `Rules` and run a lookup to see **which Rules write to each variable and which ones read it**.

In the humidity example, two Rules share a single variable. The first writes the finished message. The second reads it and sends it to the speaker.

If several Rules write to the same variable, the dashboard lists their names and shows a count. It flags conflicts when the variable keys, result types, or units don’t match.

<details>
<summary>How do I look up linked Rules?</summary>

You can view saved values without a token. To look up linked Rules, you’ll need a personal access token (PAT).

1. On the dashboard, select `Rules → Create a PAT`.
2. Grant read access to Devices and Rules only.
3. Enter the token on the dashboard and select `Look up`.

Your browser sends the token only to the SmartThings API over HTTPS and doesn’t save it. Refreshing the dashboard clears the lookup results.

</details>

<details>
<summary>How do I reuse a slot?</summary>

Check the linked Rules first. Even if the lookup finds no references, check routines you created in the SmartThings app and any unsaved drafts separately.

If nothing uses the variable, expand it and select `Release`. Review the child device, variable, and current value. Confirming the release **deletes the saved value** and frees the slot for another automation.

Releasing a variable doesn’t require a token. Always release it manually from the dashboard. Keep this step out of your automations.

</details>

### 6. Resources for developers and agents

Rules Kit uses the SmartThings Rules API’s `map` operand to pass readings from multiple devices to the Edge driver in a single command.

To calculate the average humidity, the Rule sends all three readings to the hub at once. There’s no need to store each reading in a separate variable or wait for three separate updates.

<details>
<summary>🔍 How do three sensor readings fit into one command?</summary>

Suppose the bathroom has the highest humidity. Rule 1 calls `renderText` on RK Text with this `map` as its last argument.

```json
{
  "map": {
    "living": {
      "device": {
        "devices": ["<living>"],
        "component": "main",
        "capability": "relativeHumidityMeasurement",
        "attribute": "humidity",
        "trigger": "Never"
      }
    },
    "bedroom": {
      "device": {
        "devices": ["<bedroom>"],
        "component": "main",
        "capability": "relativeHumidityMeasurement",
        "attribute": "humidity",
        "trigger": "Never"
      }
    },
    "bathroom": {
      "device": {
        "devices": ["<bathroom>"],
        "component": "main",
        "capability": "relativeHumidityMeasurement",
        "attribute": "humidity",
        "trigger": "Never"
      }
    }
  }
}
```

Replace `<living>`, `<bedroom>`, and `<bathroom>` with the corresponding sensor IDs. Each reference sets `trigger` to `Never`, so the Rule reads the sensors without triggering on changes in humidity.

For the readings in our example, the driver receives these values.

```json
{
  "living": 45,
  "bedroom": 55,
  "bathroom": 65
}
```

The keys in the map are the names you use in the template.

| Template expression | Result |
| --- | ---: |
| `{{bathroom:0}}` | 65 |
| `{{mean(living,bedroom,bathroom):0}}` | 55 |
| `{{bathroom-mean(living,bedroom,bathroom):0}}` | 10 |

Put all three expressions in one template and you get the announcement from section 4.

> 🔊 **“Average humidity is 55%. The bathroom is at 65%, 10 percentage points above average.”**

Only the finished message takes up a slot. The sensor readings and intermediate results stay within the command.

[See the complete Rule JSON and execution flow](docs/agent-guide.md#8-write-and-save-rules)

</details>

#### Documentation and source code

| Resource | What you’ll find |
| --- | --- |
| 🤖 [Agent guide](docs/agent-guide.md) | Device discovery, Rule design, and verification |
| 📖 [Usage and examples](docs/usage.md) (Korean) | Variables, formulas, message templates, and Rules API examples |
| 🧮 [Operations](docs/operations.md) (Korean) | How the driver evaluates and validates expressions |
| 🛠️ [Builds and updates](docs/maintenance.md) (Korean) | How to package and update the Edge driver |
| 📂 [Edge driver](driver/src/) | Lua code that runs on the hub |
| 📂 [Built-in guides](guides/guide.mjs) | Source for the instructions each device exposes through its capabilities |

<details>
<summary>Build and test locally</summary>

You can build and test Rules Kit without a SmartThings account or hub.

**Prerequisites**

- Node.js 24
- Lua 5.3

Make sure `lua53.exe` is on your `PATH` on Windows, or `lua` on other systems.

```sh
npm ci
npm run build
npm test
```

The build writes the Edge driver package, capability definitions, presentations, translations, and built-in guide to `dist/`.

If you have Microsoft Edge installed, you can also run the dashboard tests.

```sh
npm run test:dashboard
```

The public repository includes [sample registration settings](driver/registration.json) for local builds. Before deploying your own driver, see [Builds and updates](docs/maintenance.md) (Korean).

</details>

#### License

Copyright © 2026 WoongTs<br>
Licensed under the [Apache License 2.0](LICENSE).

[↑ 맨 위로 · Back to top](#rules-kit)
