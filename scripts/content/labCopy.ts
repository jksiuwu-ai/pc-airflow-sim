// Title, question and controls, interpretation, follow-up experiment.
// Order within each experiment: English, Hong Kong, Japanese, Korean.
export const stories = [
[
['Do more fans mean better cooling?', 'Start with two side intakes and a rear exhaust. Add three bottom intakes, then three roof exhausts. Does each extra bank buy the same temperature drop?', 'The big GPU change comes from feeding the underside of the card. Filling the roof brings the flow balance closer to neutral, yet the GPU barely moves. A fraction of a degree is too small to pick a real-world winner.', 'Start with six. Switch off the bottom fan furthest from the rear and check how much of the gain survives.'],
['風扇愈多就愈涼？','先用兩把側入風同一把後排風，再加三把底部入風，最後加三把頂部排風。兩次加風扇，效果差幾遠？','顯示卡下方有冷風補入時，GPU 溫度跌得最多。加頂排令進排氣量更接近，但 GPU 溫度幾乎冇變。零點幾度嘅差距不足以判定實機邊組好。','由六把開始，關掉離機尾最遠嗰把底扇，睇下仲保留到幾多降溫效果。'],
['ファンは多いほど冷える？','側面吸気2基と背面排気1基から始め、底面吸気3基、次に天面排気3基を追加します。どちらの追加が効くでしょうか。','GPUの下に外気を送ると温度が大きく下がります。天面排気で給排気量は近づきますが、GPU温度はほぼ同じです。小数点以下の差で実機の優劣は決められません。','6基の構成から、背面から最も遠い底面ファンを止めて比べてください。'],
['팬이 많을수록 더 시원할까?','측면 흡기 2개와 후면 배기 1개에 하단 흡기 3개, 이어서 상단 배기 3개를 추가합니다. 두 번의 효과가 같을까요?','GPU 아래로 공기를 보낼 때 온도가 가장 크게 떨어집니다. 상단 배기를 더하면 흡배기량 차이는 줄지만 GPU 온도는 거의 같습니다. 소수점 차이로 실제 성능을 판단하기는 어렵습니다.','6개 구성에서 후면과 가장 먼 하단 팬을 끄고 효과가 얼마나 남는지 확인하세요.']
],
[
['Can a GPU swap heat up the CPU?', 'Keep the CPU at the same gaming power and leave the three case fans alone. Change only the graphics card and follow the CPU column.', 'The hotter card sends more heat into the tower intake. The plume column estimates that contribution. It is already in the CPU result. Card length and cooler design also change, so this is not a watts-only test.', 'Open the highest-power row. Add one bottom intake before changing the CPU cooler.'],
['換顯示卡會令 CPU 更熱？','固定 CPU 遊戲功耗同三把機箱風扇，只換顯示卡。今次要留意 CPU 嗰欄。','高功耗顯示卡嘅熱風會吹向塔式散熱器。「GPU 熱流」估算已計入 CPU 溫度。換卡亦會改變卡長同散熱設計，唔可以將差距全部歸因於功耗。','打開最高功耗嗰組，換 CPU 散熱器之前先加一把底部入風。'],
['GPUを替えるとCPUも熱くなる？','ゲーム時のCPU電力とケースファン3基を固定し、GPUだけを交換してCPU温度を追います。','GPU排熱がタワーの吸気に届きます。熱流の推定値はCPU温度に含まれます。カード長や冷却機構も変わるため、電力だけの効果ではありません。','最大電力の構成で、CPUクーラーを替える前に底面吸気を1基追加してください。'],
['GPU를 바꾸면 CPU도 뜨거워질까?','게임 중 CPU 전력과 케이스 팬 3개를 고정하고 그래픽 카드만 교체해 CPU 온도를 살펴봅니다.','GPU 열기가 타워 흡기로 들어옵니다. 열류 추정치는 CPU 온도에 이미 포함됩니다. 카드 길이와 냉각 구조도 달라져 전력만의 차이는 아닙니다.','전력이 가장 높은 구성에서 CPU 쿨러를 교체하기 전에 하단 흡기를 하나 추가하세요.']
],
[
['Four fans, three pressure balances','Use the same four slots. Reverse the bottom fan, then one side fan. Compare intake minus exhaust in CFM with the dust index.', 'Equal counts do not guarantee equal flow. Panels resist air differently. When exhaust exceeds intake, the model assigns more flow to unfiltered gaps. Dust is an index, not a cleaning schedule.', 'On the negative-flow row, reduce one exhaust speed until the flow difference approaches zero.'],
['四把風扇，三種氣壓','固定四個槽位，先反轉底扇，再反轉一把側扇。對照進風減排風嘅 CFM 差額同入塵指數。','進排風扇數量一樣，風量亦可能受面板阻力影響。排風多過進風，模型會估算更多空氣經未過濾嘅縫隙入箱。入塵指數唔代表清潔週期。','從負壓嗰組降低一把排風扇嘅轉速，試下令風量差接近零。'],
['4基で作る3通りの圧力差','同じ4か所で底面、次に側面1基を反転し、吸気量から排気量を引いた値とほこり指数を比べます。','同数でもパネルの抵抗で風量は異なります。排気過多では隙間からの吸気が増える想定です。指数は清掃間隔を示しません。','負圧の構成で排気1基の回転数を落とし、差をゼロに近づけてください。'],
['팬 4개로 만드는 세 가지 압력 균형','동일한 네 자리에서 하단 팬과 측면 팬 하나를 차례로 뒤집고 흡기량에서 배기량을 뺀 값과 먼지 지수를 비교합니다.','개수가 같아도 패널 저항에 따라 풍량이 달라집니다. 배기가 많으면 틈새 흡기가 늘어난다고 가정합니다. 먼지 지수는 청소 주기가 아닙니다.','음압 구성에서 배기 팬 하나의 속도를 줄여 풍량 차이를 0에 가깝게 맞춰 보세요.']
],
[
['Where should a 360 mm radiator go?', 'First flip the top radiator from exhaust to intake. Then move it to the front and move the displaced case fans upstairs as exhausts. Only the first pair isolates direction.', 'The top intake draws cool air over the radiator but passes CPU heat toward the GPU. The front layout changes the outlet path too. Judge both temperatures before choosing a mount.', 'Try reducing radiator speed alone. Check thickness and graphics card clearance against the actual parts before mounting.'],
['360 mm 冷排應該裝邊？','先將頂排由排風反轉做入風，再將冷排搬到前面，原本嘅前扇改放頂部排風。只有頭兩組單獨比較方向。','頂部入風令冷排接觸外面嘅冷空氣，但 CPU 廢熱會走向顯示卡。前置方案亦改變咗出風路徑，揀位置要同時睇兩個溫度。','只降低冷排風扇轉速再比一次。安裝前要核對實物厚度同顯示卡空間。'],
['360 mmラジエーターはどこに置く？','天面排気を吸気に反転し、次に前面へ移して前面ファンを天面排気にします。向きだけの比較は最初の2例です。','天面吸気では外気でラジエーターを冷やせますが、CPUの熱はGPU側へ流れます。前面配置では排気経路も変わるため両方の温度を確認します。','ラジエーターの回転数だけを下げて比較し、取り付け前に厚みとカードの隙間を実物で確認してください。'],
['360 mm 라디에이터는 어디에 달까?','상단 배기를 흡기로 바꾼 다음 전면으로 옮기고 기존 전면 팬을 상단 배기로 둡니다. 처음 두 구성만 방향 차이를 보여 줍니다.','상단 흡기는 외기로 라디에이터를 식히지만 CPU 열을 GPU로 보냅니다. 전면 구성은 배기 경로도 달라 두 온도를 함께 봐야 합니다.','라디에이터 속도만 낮춰 보세요. 설치 전 실제 두께와 그래픽 카드 여유 공간을 확인하세요.']
],
[
['What if every fan blows in?', 'Six fans stay in place. Start with six intakes, turn the rear into an exhaust, then reverse the last bottom fan as well.', 'With no powered exhaust, the model lets air escape through passive openings. That assumption matters here. The small GPU difference in the first pair is weak evidence for buying an extra exhaust.', 'Look at the third row. Pulling air out below the GPU competes with the adjacent intake. Try moving that outlet to the roof.'],
['全部風扇都入風會點？','固定六把風扇，先全部入風，再將後扇改排風，最後連最尾一把底扇都改做排風。','全部入風時模型假設空氣可以經被動開口排出。頭兩組 GPU 溫差好細，單靠呢個結果難以判斷值唔值得另買排風扇。','留意第三組，顯示卡下面嘅排風會同旁邊入風爭氣流。試將呢個排風位移去頂部。'],
['全ファンを吸気にしたら？','6基を吸気にし、背面、次に底面の端の1基も排気に変えます。','全吸気では自然に開口部から空気が抜けると仮定します。最初の2例のGPU温度差だけで排気ファンの購入を決めるのは早計です。','3例目はGPU下の排気が隣の吸気と競合します。排気を天面に移してみましょう。'],
['모든 팬을 흡기로 두면?','6개를 모두 흡기로 놓고 후면 팬, 이어서 끝쪽 하단 팬도 배기로 전환합니다.','전부 흡기일 때는 틈으로 공기가 빠진다고 가정합니다. 처음 두 구성의 GPU 온도 차이만으로 배기 팬 구매를 결정하기 어렵습니다.','세 번째 구성은 GPU 아래 배기가 옆 흡기와 경쟁합니다. 해당 배기를 상단으로 옮겨 보세요.']
],
[
['Is one bottom fan enough?', 'Leave the side intakes and rear exhaust alone. Compare an empty floor, one central intake and a full row under the GPU.', 'The centre fan accounts for more than half the total GPU drop. The extra pair still helps, but each one contributes less on average. The model assumes an unobstructed floor.', 'Move the single fan to each end. Keep its speed fixed to test placement before spending on a pair.'],
['一把底扇夠唔夠？','固定側入風同後排風，對比冇底扇、中央一把同整排底扇。','中央一把已經帶來超過一半嘅 GPU 降溫幅度。多兩把仲有改善，但平均每把嘅效果變細。模型假設機箱底部冇額外遮擋。','維持同一轉速，將中央嗰把分別移去兩端，試過位置先決定買唔買多兩把。'],
['底面ファンは1基で十分？','側面吸気と背面排気を固定し、底面なし、中央1基、底面全体を比べます。','中央1基で GPU 温度低下の半分以上を得られます。追加の2基は1基あたりの効果が小さくなります。床に障害物がない想定です。','1基を同じ回転数で両端に移し、追加購入の前に位置の違いを試してください。'],
['하단 팬 하나로 충분할까?','측면 흡기와 후면 배기를 고정하고 하단 팬 없음, 중앙 하나, 전체 하단 흡기를 비교합니다.','중앙 하나로 GPU 온도 하락 폭의 절반 이상을 얻습니다. 두 개를 더하면 개당 효과는 작아집니다. 바닥에 장애물이 없다고 가정합니다.','같은 속도로 팬 하나를 양 끝에 옮겨 보고 추가 구매를 결정하세요.']
],
[
['O11 Vision Compact with a glass roof','Can closing the roof make a difference when no fans are mounted there? Toggle the glass setting before adding a second rear exhaust.', 'The first pair ties because glass mode disables top fan slots that were already empty. This model cannot resolve differences in leakage through an unpowered roof. The second rear outlet changes flow balance more than GPU temperature.', 'Compare the two glass layouts with your own card. The rear positions are the useful controls when the top is closed.'],
['O11 Vision Compact 玻璃頂點配？','頂部冇裝風扇時，換玻璃頂有冇分別？先切換玻璃模式，然後加第二把後排風。','頭兩組一樣，因為玻璃模式停用嘅頂扇位本身已經冇風扇。模型分辨唔到冇風扇時頂板漏風嘅差異。第二把後扇對風量平衡影響大過 GPU 溫度。','用自己張卡對比兩套玻璃頂配置。封頂後可以由後排風入手。'],
['O11 Vision Compactのガラス天板','天面ファンなしでガラスに切り替え、その後に背面排気を1基追加します。','天面の空きスロットが無効になるだけなので最初の2例は同じです。自然漏気の違いは再現できません。背面2基目はGPU温度より風量差に効きます。','ガラス天板の2例を自分のGPUで比べ、背面排気を調整しましょう。'],
['O11 Vision Compact 유리 상단 구성','상단 팬 없이 유리 모드로 바꾼 다음 후면 배기 하나를 추가합니다.','빈 상단 자리가 비활성화되므로 처음 두 결과가 같습니다. 패널 틈의 자연 환기 차이는 재현하지 못합니다. 두 번째 후면 팬은 GPU 온도보다 풍량 균형에 영향을 줍니다.','유리 모드 두 구성을 본인 GPU로 비교하며 후면 배기를 조절하세요.']
],
[
['RTX 5090 cooling across three loads','Hold the six-fan layout fixed. Compare idle, gaming and stress with the same power supply. Read CPU and GPU watts alongside temperatures.', 'Stress raises both heat sources. In this run the CPU takes the larger temperature step from gaming to stress. A gaming GPU result alone cannot tell you how much CPU headroom remains.', 'Load the stress row and change the cooler alone. These are fixed power presets, not a prediction for a particular game.'],
['RTX 5090 三種負載散熱比較','固定六把風扇同電源，對比待機、遊戲同壓力測試。睇溫度時一併睇 CPU 同 GPU 功耗。','壓力測試令兩個熱源一齊升溫。今次由遊戲轉到壓力測試，CPU 升幅更大。單靠遊戲嘅 GPU 溫度睇唔到 CPU 仲有幾多餘量。','打開壓力測試嗰組，只換散熱器。負載係預設功耗，唔代表指定遊戲。'],
['RTX 5090の負荷別冷却','6基と電源を固定し、アイドル、ゲーム、高負荷でCPUとGPUの消費電力と温度を比較します。','高負荷では両方が発熱します。ゲームから高負荷ではCPUの温度上昇が大きく、ゲーム中のGPU温度だけではCPUの余裕を判断できません。','高負荷でクーラーだけを変更します。電力は固定値で特定ゲームの予測ではありません。'],
['RTX 5090 부하별 냉각','팬 6개와 전원 공급 장치를 고정하고 대기, 게임, 스트레스 상태의 CPU와 GPU 전력과 온도를 비교합니다.','스트레스 상태에서 두 열원이 모두 뜨거워집니다. 게임 대비 CPU 온도가 더 크게 올라 GPU 온도만으로 CPU 여유를 판단하기 어렵습니다.','스트레스 구성에서 쿨러만 교체하세요. 전력은 특정 게임을 예측한 수치가 아닌 고정값입니다.']
],
[
['The easy mistake when reversing a tower','Reverse the tower while the rear fan still exhausts. Then turn that rear fan into an intake. Watch the CPU and GPU separately.', 'In the middle layout the tower draws from the rear while the rear fan pulls air away. The CPU estimate improves even as the GPU warms. The last layout feeds the tower directly, but relies on passive outlets.', 'Do not choose by CPU temperature alone. Try a roof exhaust and inspect pressure and clearance.'],
['反轉塔散時最易忽略嘅風扇','保持後扇排風，反轉塔散，再將後扇改入風。分開睇 CPU 同 GPU。','中間嗰組塔散由後方吸氣，後扇同時向外抽。CPU 估算跌咗，GPU 反而升溫。最後一組後扇直接供氣畀塔散，但要靠被動開口排氣。','唔好只睇 CPU 溫度。試加頂排，同時檢查氣壓同安裝空間。'],
['タワーの反転で見落とす背面ファン','背面排気のままタワーを反転し、次に背面も吸気にします。CPUとGPUを別々に追います。','中央の例では背面の空気をタワーと排気ファンが取り合います。CPUは下がってもGPUは上昇します。最後は直接吸気できますが自然排気に頼ります。','CPU温度だけで選ばず、天面排気を追加して圧力と干渉を確認しましょう。'],
['타워 방향을 바꿀 때 놓치기 쉬운 후면 팬','후면 배기를 유지하고 타워를 뒤집은 뒤 후면도 흡기로 바꿉니다. CPU와 GPU를 따로 봅니다.','가운데 구성은 타워와 후면 배기가 공기를 나눠 씁니다. CPU가 내려가도 GPU는 올라갑니다. 마지막 구성은 타워에 직접 흡기하지만 자연 배기에 의존합니다.','CPU 온도만 보지 말고 상단 배기를 추가해 압력과 간섭을 확인하세요.']
],
[
['Why does room temperature matter?', 'Change only the room setting in five-degree steps. Subtract ambient temperature from each GPU reading to compare the cooler on equal terms.', 'The rise above ambient stays constant in this example. The model adds room temperature to a calculated heat rise at fixed power and fan settings. Real fan curves and power limits can change that relationship.', 'Repeat with a hotter CPU. Once a reading reaches its temperature limit, check the warning instead of extrapolating the straight line.'],
['室溫點解咁重要？','每次只改室溫五度，用 GPU 讀數減室溫，再公平比較散熱效果。','今次高於室溫嘅溫差維持不變。模型喺固定功耗同風扇設定下，將計出嘅溫升加落室溫。實機風扇曲線同功耗限制可能改變呢個關係。','換一款發熱更高嘅 CPU 再試。讀數到達溫度上限就要睇警告，唔好直線推算。'],
['室温の違いをどう読む？','室温だけを5度刻みで変更し、GPU温度から室温を引いて比べます。','この例では室温との差が一定です。固定電力と回転数で求めた上昇分を室温に足すためです。実機ではファン制御や電力制限で変わります。','より高発熱のCPUでも試し、上限に達したら直線で外挿せず警告を確認してください。'],
['실내 온도가 중요한 이유','실내 온도만 5도씩 바꾸고 GPU 온도에서 실내 온도를 빼서 비교합니다.','여기서는 실내 대비 상승 폭이 일정합니다. 고정 전력과 팬 설정에서 계산한 상승분을 실내 온도에 더하기 때문입니다. 실제 팬 제어나 전력 제한에 따라 달라집니다.','발열이 높은 CPU에서도 반복해 보세요. 온도 상한에 도달하면 직선으로 예측하지 말고 경고를 확인하세요.']
]
] as const;
