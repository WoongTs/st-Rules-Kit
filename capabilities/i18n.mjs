import {slots} from "../lib/slot-model.ts";
// Korean and English stay paired. Only the browser strings go into the LAN page.
const terms={
  dashboard:["변수 현황판","Variable dashboard"],
  status:["상태","Status"],
  ready:["준비됨","Ready"],
  refresh:["새로고침","Refresh"],
  usage:["사용 중인 변수","Variables in use"],
  calculator:["계산기","Calc"],
  text:["문구","Text"]
};

// These codes come from the slot engine. Keep the original codes in Rule data.
export const problems={
  uncertain:["갱신 확인 필요","Update unconfirmed"],
  conflict:["변수 설정 충돌","Variable conflict"],
  bad_arguments:["입력 확인 필요","Check inputs"],
  bad_formula:["수식 오류","Invalid formula"],
  bad_token:["문구 형식 오류","Invalid placeholder"],
  bad_text:["문구 오류","Invalid text"],
  empty_text:["빈 문구","Empty text"],
  bad_key:["키 오류","Invalid key"],
  bad_label:["변수명 오류","Invalid variable name"],
  bad_unit:["단위 오류","Invalid unit"],
  bad_sequence:["생성 순번 오류","Invalid sequence"],
  bad_visibility:["표시 설정 오류","Invalid visibility setting"],
  bad_role:["기기 유형 오류","Wrong device type"],
  bad_slot:["슬롯 오류","Invalid slot"],
  divide_by_zero:["0으로 나눌 수 없음","Cannot divide by zero"],
  not_number:["숫자 입력 필요","Number required"],
  nonfinite:["숫자 범위 초과","Number out of range"],
  not_map:["입력 맵 필요","Input map required"],
  nested_value:["중첩된 입력","Nested input"],
  arity:["입력 인자 확인 필요","Check arguments"],
  unbound:["입력값 누락","Missing input"],
  unused_key:["사용하지 않은 키","Unused key"],
  unused_result:["사용하지 않은 결과","Unused result"],
  result_collision:["결과 키 충돌","Result key conflict"],
  unsupported_operation:["지원하지 않는 연산","Unsupported operation"],
  unsupported_command:["지원하지 않는 명령","Unsupported command"],
  save_failed:["저장 실패","Could not save"],
  failed:["처리 오류","Processing error"]
};

export const webText={
  ...terms,
  all:["전체","All"], issue:["확인 필요","Issues"],
  updated:["조회 시각","Last refreshed"],
  related:["연결된 Rule","Linked Rules"], issuePat:["PAT 발급 ↗","Create a PAT ↗"],
  permissions:["읽기 권한 · 장치, Rules","Read access · Devices, Rules"],
  trust:["이 화면은 HTTP로 열립니다. 신뢰하는 네트워크에서만 사용하세요. PAT는 SmartThings에만 전송하며 저장하지 않습니다.","This page uses HTTP. Use a trusted network. Your PAT goes only to SmartThings and isn’t saved."],
  lookup:["조회","Look up"], checking:["연결된 Rule 조회 중…","Checking linked Rules…"],
  summary:["Rule {n}개 확인 · 변수를 펼쳐 연결을 확인하세요.","Checked {n} Rules. Expand a variable to see its links."],
  partial:["일부만 확인","Partial results"], unchecked:["연결 Rule 미확인","Linked Rules not checked"],
  noLinks:["조회한 Rule 중 참조 없음","No references in the Rules checked"],
  scope:["앱에서 만든 루틴은 제외됩니다.","Routines created in the app are excluded."],
  writers:["갱신 Rule","Written by"], readers:["읽는 Rule","Read by"], disabled:["사용 안 함","Disabled"],
  writersCount:["갱신 Rule {n}개","Written by {n} Rules"],
  keyConflict:["변수 키 충돌","Variable key conflict"],
  formatConflict:["결과 형식 또는 단위 불일치","Result type or unit mismatch"],
  denied:["PAT와 장치, Rules 읽기 권한을 확인하세요.","Check your PAT and read access to Devices and Rules."],
  mapping:["현황판과 일치하는 기기를 찾지 못했습니다. 허브 주소와 계정을 확인하세요.","Couldn’t match this dashboard to a device. Check the hub address and account."],
  limited:["조회 한도에 도달했습니다. 잠시 후 다시 시도하세요.","Request limit reached. Try again later."],
  lookupError:["Rule을 조회할 수 없습니다. 연결을 확인하세요.","Couldn’t load Rules. Check your connection."],
  release:["반납","Release"], question:["이 변수를 반납할까요?","Release this variable?"],
  impact:["저장값을 복구할 수 없고 연결된 자동화가 작동하지 않을 수 있습니다.","The saved value will be lost and linked automations may stop working."],
  released:["반납 완료","Released"], changed:["변수가 바뀌었거나 사용 중입니다. 반납하지 않았습니다.","The variable changed or is busy. It wasn’t released."],
  uncertain:["반납 결과를 확인할 수 없습니다. 새로고침해 주세요.","Couldn’t confirm the release. Refresh to check."],
  rejected:["반납 요청이 거부됐습니다. 현황판 주소를 확인하세요.","Release rejected. Check the dashboard address."],
  search:["검색","Search"], searchVariables:["변수 검색","Search variables"],
  placeholder:["기기, 변수명, 슬롯, 키 검색","Search by device, variable, slot or key"],
  filters:["변수 필터","Variable filters"],
  loading:["불러오는 중…","Loading…"],
  justNow:["방금","Just now"],
  unavailable:["확인 불가","Unavailable"],
  trueValue:["참 (1)","True (1)"], falseValue:["거짓 (0)","False (0)"],
  boolTrue:["참","True"], boolFalse:["거짓","False"],
  child:["자녀 기기","Child device"], key:["변수 키","Variable key"],
  attribute:["결과 속성","Result attribute"], type:["형식","Type"], unit:["단위","Unit"],
  success:["마지막 갱신","Last updated"],
  fullTextError:["전체 문구를 불러올 수 없습니다. 새로고침해 주세요.","Couldn’t load the full text. Refresh to try again."],
  unassigned:["미배정 슬롯 {n}개","Unassigned slots ({n})"],
  reservations:["Rule 예약 여부 미확인","Check Rules before use"],
  empty:["등록된 자녀 기기가 없습니다.","No child devices added yet."],
  clear:["확인할 항목이 없습니다.","No issues found."],
  noResults:["검색 결과가 없습니다.","No matching variables."],
  refreshError:["새로고침 실패 · 이전 조회 결과입니다.","Refresh failed. Showing the previous results."],
  connectionError:["연결을 확인하고 새로고침해 주세요.","Check your connection and refresh."]
};
export const types={
  number:["숫자","Number"],integer:["정수","Integer"],bool:["참·거짓","Boolean"],
  boolean:["참·거짓 (0/1)","Boolean (0/1)"],
  text:["문장","Plain text"],message:["제목과 본문","Title and body"]
};
export const errors={
  ...problems,stale:["갱신 대기","Awaiting update"],
  missing:["자녀 연결 확인 필요","Check child device connection"],pending:["등록 대기","Waiting for registration"]
};

// Match the original bridge and address values exactly. Use path-safe names in
// the translation files so localized labels never become part of the protocol.
const bridgeStatus={
  ready:terms.ready,
  checking:["자녀 연결 확인 중","Checking child devices"],
  removed:["자녀 등록 해제","Child device removed"],
  invalid:["등록 인자 오류","Invalid registration details"],
  conflict:["변수 키 충돌","Variable key conflict"],
  exists:["이미 등록됨","Already registered"],
  reconnect:["기존 연결 확인 필요","Check existing connection"],
  registering:["등록 처리 중","Registering device"],
  failed:["자녀 등록 실패","Couldn’t add child device"],
  requested:["등록 요청됨","Registration requested"],
  adding:["추가 요청 확인 중","Checking registration request"]
};
const connection={
  waiting:["연결 대기","Waiting for connection"],check:["연결 확인 필요","Check connection"]
};
const childStatus={ready:terms.ready,...problems};
const child={usage:terms.usage,displayStatus:terms.status};
const cards={
  overview:{label:["기기 구성","Device overview"],attributes:{summary:["기기 구성","Device overview"]}},
  address:{label:terms.dashboard,attributes:{url:terms.dashboard},values:{url:connection}},
  bridge:{label:["기기 관리","Device management"],attributes:{status:terms.status},values:{status:bridgeStatus},
    commands:{addCalculator:["계산기 추가","Add calculator"],addText:["문구 생성기 추가","Add text composer"],
      refreshChildren:["목록 새로고침","Refresh list"]}},
  calculator:{label:["계산기","Calculator"],attributes:child,values:{displayStatus:childStatus}},
  text:{label:["문구 생성기","Text composer"],attributes:child,values:{displayStatus:childStatus}}
};

const map=(obj,fn)=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,fn(v,k)]));
export const translations=map(cards,card=>["ko","en"].map((tag,i)=>{
  const label=pair=>({label:pair[i]});
  return {tag,...label(card.label),attributes:map(card.attributes,(pair,name)=>{
    const values=card.values?.[name];
    return {...label(pair),...(values&&{i18n:{value:map(values,label)}})};
  }),...(card.commands&&{commands:map(card.commands,label)})};
}));

export function detailView(role) {
  const {attributes,values,commands={}}=cards[role];
  const rows=Object.keys(attributes).map(name=>{
    const path="i18n.attributes."+name;
    // displayStatus is the translation namespace, not a second event source.
    const field=name==="displayStatus"?"status":name;
    const state={label:"{{"+field+".value}}"};
    if(values?.[name]) state.alternatives=Object.entries(values[name]).flatMap(([id,pair])=>{
      const value="{{"+path+".i18n.value."+id+".label}}";
      if(name!=="displayStatus") return [{key:pair[0],value}];
      // Existing hubs already emit status. Reuse the same translation for all
      // slot-qualified errors, without making the driver emit another event.
      if(id==="ready"||id==="bad_arguments") return [{key:id,value}];
      return slots.map(slot=>({key:slot+" · "+id,value}));
    });
    return {label:"{{"+path+".label}}",displayType:"state",state};
  });
  for(const command of Object.keys(commands)) rows.push({
    label:"{{i18n.commands."+command+".label}}",displayType:"pushButton",pushButton:{command}
  });
  return rows;
}
