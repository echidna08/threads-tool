#!/bin/sh
# 디자인 점검용 가짜 확장 페이지를 빌드 폴더에 만든다 (크롬 API 흉내 + 예시 데이터 4,500여 행).
# 사용: npx wxt build && sh dev/make-sim.sh && python -m http.server 5174 --directory .output/chrome-mv3
#   http://localhost:5174/sim-panel.html#/          제어판 (무료)
#   http://localhost:5174/sim-panel.html?plan=pro#/  유료 상태
#   http://localhost:5174/sim-popup.html?page=followers&running=1  팝업 (수집 중)
#   ?empty=1 을 붙이면 데이터 없는 상태
set -e
cd "$(dirname "$0")/.."
out=${1:-.output/chrome-mv3}   # 인스타: sh dev/make-sim.sh .output-instagram/chrome-mv3 (주소에 ?ig=1)
cp dev/sim-stub.js "$out/"
for p in panel popup; do
  sed 's#<head>#<head>\n    <script src="/sim-stub.js"></script>#' "$out/$p.html" > "$out/sim-$p.html"
done
# 웹스토어 스크린샷 틀 (dev/store-shot.html?shot=dashboard|leads|popup|data|report)
cp dev/store-shot.html dev/tall-shot.html "$out/"
mkdir -p "$out/store-fonts" && cp src/assets/fonts/pyeojin/*.woff2 "$out/store-fonts/"
echo "sim-panel.html, sim-popup.html, store-shot.html 만들었어요"
