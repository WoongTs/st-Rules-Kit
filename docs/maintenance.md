# Rules Kit 1.1 개발과 인계

[연산 구현과 검증](operations.md)에서 다중 입력과 수식 함수의 처리 규칙을 확인한다. 사용자 문법은 [1.1 사용법](usage.md)에 있다.

## 수정할 파일

| 변경 대상 | 원본 |
| --- | --- |
| 부모·자녀 등록, 명령 처리, 이벤트 | [init.lua](../driver/src/init.lua), [bridge.lua](../driver/src/bridge.lua) |
| 슬롯과 영속성, 수식, 문구 생성 | [slots.lua](../driver/src/slots.lua), [formula.lua](../driver/src/formula.lua), [variables.lua](../driver/src/variables.lua) |
| 명령 인자, 결과 형식, 변수 이름 | [슬롯 규격](../lib/slot-model.ts), [미리보기와 Rule 참조](../lib/slots.ts) |
| 프로필, Capability, 앱 카드, 번역 | [모델](../capabilities/model.mjs), [기본 스키마](../capabilities/schemas.json), [부모 정의](../capabilities/bridge.json), [한영 표시](../capabilities/i18n.mjs) |
| 기기 내장 가이드와 공개 예제 | [역할별 문법과 예시](../guides/guide.mjs), [사용 설명서](usage.md), [CLI 에이전트 가이드](agent-guide.md), [한영 README](../README.md) |
| 현황판과 LAN 서버 | [화면](../dashboard/), [HTTP 처리](../driver/src/web.lua), [변수 조회와 반납](../driver/src/dashboard.lua) |
| ZIP과 별도 등록 파일 | [조립](../scripts/sources.mjs), [빌드](../scripts/package.mjs) |

## 빌드

`driver/`에는 직접 작성하는 Lua와 설정이 있다. `npm run build`가 프로필 세 개, 슬롯 규격, 내장 가이드, 웹 리소스를 추가한다. 업로드에는 조립된 ZIP을 사용한다. `dist/`는 다시 생성할 수 있다. Capability 12개, 표시 정의 12개, 한영 번역 10개와 가이드 한 개는 ZIP 밖에 생성된다.

`npm test`는 문서 예시와 미리보기, 변수 저장과 복원, 기기 명령 처리, 조립한 패키지의 모의 기동을 검사한다. 사용 설명서와 에이전트 가이드의 JSON 코드 블록 바로 앞에는 `<!-- example:humidity-text -->`처럼 문서 안에서 고유한 식별자를 붙인다. 영문 소문자와 숫자, 하이픈을 쓸 수 있다. [예제 검사](../tests/slot-driver.test.mjs)는 이 식별자로 연결된 Rule을 찾아 입력과 결과를 대조한다.

`npm run test:dashboard`는 테스트용 데이터로 브라우저의 언어 표시, 선택적 Rule 조회와 반납 흐름을 확인한다. 실제 기기 동작은 별도로 확인한다.

## 업데이트

- [드라이버 설정](../driver/config.yml)은 빌드용 템플릿이다. [등록 설정](../driver/registration.json)의 `packageKey`, `networkId`, `childViews`를 빌드에 반영한다. 공개 소스는 예시 키와 빈 표시 ID 목록으로 로컬 빌드와 테스트를 지원한다.
- 직접 등록할 때는 소유한 패키지 키와 고유한 부모 네트워크 ID를 지정한다. 기존 설치를 갱신할 때는 해당 패키지 키와 네트워크 ID, 자녀 등록 키를 유지한다. 별도 자녀 표시 ID를 쓰면 `strc-calculator`와 `strc-composer`를 함께 지정한다. 커스텀 Capability는 `strc.*`를 참조한다.
- 두 채널이 같은 Capability 정의를 사용한다. 사용 중인 속성 형식과 명령 인자를 바꾸기 전에 이미 배포한 버전과 연결된 Rule에 미칠 영향을 먼저 확인한다. 카드 구조가 바뀌면 자녀 프로필의 표시 ID와 한영 번역도 대조한다.
- 시험 채널에서 허브별로 설치된 드라이버 버전을 확인한다. 자녀 기기의 `bindings`에서 정상 배정된 슬롯의 `state`가 기대한 변수 키와 일치하는지 확인한다. 문구 생성기의 `templateSyntax.value`에 `{{mean(` 예시가 있으면 수식 템플릿을 지원한다.
- 드라이버와 내장 가이드가 갱신돼도 허브에 새 Capability 정의가 반영되기 전에는 상태 발행에 실패할 수 있다. 이때는 [정의 전파 시간](https://community.smartthings.com/t/when-modified-custom-capabilities-are-updated-on-the-hub/245005/16)을 고려해 다시 확인한다.
- 공개 배포는 시험을 통과한 같은 버전을 지정한다. 실제 계정·허브의 식별자, 인증 정보, Rule 원문, 실험 결과는 이 프로젝트에 보관하지 않는다.
