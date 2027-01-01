import type {Locale} from '../types/hardware';
export function optimizerLabels(locale:Locale){
 const lang=({en:0,'zh-HK':1,ja:2,ko:3})[locale];
 const l=(en:string,zh:string,ja:string,ko:string)=>[en,zh,ja,ko][lang];
 return {
 l,overall:l('Best overall','綜合最佳','総合','종합 추천'),cpu:l('Lowest CPU','CPU 最低溫','CPU 最低','CPU 최저'),gpu:l('Lowest GPU','GPU 最低溫','GPU 最低','GPU 최저'),
 mean:l('Lowest average','平均最低溫','平均最低','평균 최저'),quiet:l('Quiet','靜音','静音','저소음'),value:l('Best value','性價比','コスパ','가성비'),dust:l('Dust control','防塵','防塵','먼지 억제'),
 title:l('Airflow optimizer','風道最佳化','気流最適化','기류 최적화'),run:l('Find best setup','搜尋最佳配置','最適な構成を探す','최적 구성 찾기'),
 fans:l('Fans','風扇','ファン','팬'), before:l('Current','原配置','変更前','기존'),avg:l('Avg','平均','平均','평균'),
 apply:l('Apply','套用','適用','적용'),undo:l('Restore original','還原原配置','元に戻す','원래대로'),
 error:l('Check the hardware fit or relax the limits.','請檢查硬件相容性或放寬限制。','互換性や制限を確認してください。','호환성 또는 제한을 확인하세요.'),
 projection:l('Simulation estimates · Best among tested layouts. Differences under 1°C may be negligible.','模擬估算，只比較已搜尋配置。少於 1°C 嘅差異可能冇實際意義。','試した配置での推定値。1°C 未満の差は僅差です。','검색한 배치의 추정치이며 1°C 미만은 근소한 차이입니다.'),
 };
}
