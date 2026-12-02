# SELLERFIT

판매 상품, 비용, 재고와 판매 기록을 한곳에서 관리하고 예상 수익을 확인하는 React + Vite 웹앱입니다.

## 주요 기능

- 상품 등록, 수정, 삭제와 검색·분류·정렬
- 상품 설명과 사진 등록 (사진은 압축 후 현재 브라우저의 localStorage에 저장)
- 고정 및 비율 수수료를 반영한 예상 순이익·수익률과 목표 판매가 계산
- 판매 등록·수정·삭제에 따른 재고 조정
- 기간별 대시보드, 판매 통계 및 그래프
- AAPL·MSFT 시세 카드

## 로컬 실행

```bash
npm install
npm run dev
```

테스트와 프로덕션 빌드는 다음 명령으로 확인할 수 있습니다.

```bash
npm test
npm run build
```

모든 상품·판매 데이터는 현재 브라우저의 localStorage에 보관되며, 다른 브라우저나 기기와 자동 동기화되지 않습니다. 상품 사진은 용량을 줄여 저장되지만 브라우저 저장 공간을 공유하므로 필요한 사진만 등록하는 것을 권장합니다.

데일리 에코백·세라믹 머그·무선 키보드·린넨 셔츠에 연결된 Pexels 사진은 실제 상품과 다를 수 있는 참고용 스톡 이미지입니다. 이 이미지는 localStorage에 저장되지 않으며, 사용자가 업로드한 사진이 항상 우선 표시됩니다. Pexels 사진은 [Pexels 라이선스](https://www.pexels.com/license/)를 따릅니다.

## Netlify 배포

- Build command: `npm run build`
- Publish directory: `dist`
- SPA 새로고침 경로 처리는 `public/_redirects`에 설정되어 있습니다.
- 시세 카드에 필요한 Vite 환경 변수는 Netlify 사이트 설정의 환경 변수에 등록하고, 값을 저장소에 커밋하지 마세요.
