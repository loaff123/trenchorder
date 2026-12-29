# TrenchOrder

[Open TrenchOrder](https://loaff123.github.io/trenchorder/) · [简体中文](#简体中文)

Seven orders fit the courtyard records equally well. Three put the wall before the floor and four put the floor first. Choosing just one order would hide that disagreement.

TrenchOrder checks a small set of archaeological contexts. It preserves fixed relationships and minimises the total weight of contradicted observations. Pick any pair to see both minimum costs, examples of the competing orders and the records each would contradict. If a direction is impossible, the browser traces a fixed path that rules it out.

## Try the courtyard

Run `node cli.mjs demo` with Node 24. No package installation is needed. For the interactive version run `python3 -m http.server 3000 --bind 127.0.0.1` here and open http://127.0.0.1:3000/ in a modern browser. The static files use relative URLs and need HTTP for modules and the bundled example. The audit runs locally. Save a copy before reloading.

1. Pick **Wall → Floor** in the matrix. Both directions have cost 5. Use arrow keys to switch cells. The row is earlier than the column.
2. Select **Silt → Fill** in the records list. Insisting on this order raises the minimum from 5 to 9. Check the records highlighted by each example.
3. In **Edit records**, change `Silt,Fill,2` to `Silt,Fill,6`. Run the audit again. The two directions tie at cost 9 with 17 and 7 best orders. Change 6 to 7 and only the first direction remains optimal.

These are synthetic observations. A higher weight makes a record more expensive to contradict. Set weights using your own review process and test plausible alternatives. A count is the number of complete orders, **never a probability**. Unrelated contexts can exchange places without changing a single decision about the evidence. Review the original notes before revising a record.

## Bring your own input

Use 2–18 unique, case-sensitive IDs of up to 12 ASCII letters, digits, underscores or hyphens. Start with a letter or digit. Supply up to 120 rows, each with two distinct IDs in earlier-to-later order. An omitted relationship is unknown. Each direction may appear once. Opposite claims can coexist.

The editor takes comma-separated IDs and one comma-separated record per line. Use **!** for fixed records and integer penalties **1–999** otherwise. In JSON, use **0** for fixed records. A cycle of fixed records stops the audit and returns a closed path.

```json
{"ids":["A","B","C"],"claims":[["A","B",0],["B","C",3],["C","A",1]]}
```

For this case the only best order is A, B, C at cost 1. See [courtyard.json](examples/courtyard.json) for a larger input. Use plain UTF-8 JSON with just these fields and arrays, no duplicate keys, escapes, decimals or exponents. The CLI accepts regular files up to 1 MiB.

```sh
node cli.mjs plan examples/courtyard.json > audit.json
node cli.mjs verify examples/courtyard.json audit.json
node cli.mjs csv examples/courtyard.json > pairs.csv
```

The compact JSON stores the input, overall minimum, number of best orders, one example and every directed pair. Each pair's cost is its **conditional minimum**. Its count includes only orders that also attain the **global minimum**. An impossible direction has null cost and order. Verification recomputes the report with the same solver and expects its original compact format.

The CSV adds the cost increase, violated observations for each example and the weight at which the directions would tie if that record alone changed. Blank tie weights indicate no editable tie. Import IDs and counts as text in spreadsheets to preserve leading zeros and long integers.

## Checks and limits

On 576 synthetic cases, exact search reduced cost on 136 compared with greedy cycle cutting and on 30 compared with three-start insertion and relocation. The remaining comparisons tied. Both heuristics were faster at the median. The [technical report](REPORT.md) covers the assumptions, bounded search, independent checks, counterexamples and reproduction.

```sh
node --test test.mjs
python3 -I -B reference.py
node benchmark.mjs > results.json
```

This tool reviews disputed earlier/later records. It does not infer relationships from physical contact, estimate dates, model contemporaneity or establish which account is true. External constraints omitted from a small group can change the answer. Costs add, so correlated observations can overstate the case. The browser runs synchronously. The cap keeps exponential memory bounded.

MIT license. The example, interface and algorithms are included in the source. No external runtime assets.

## 简体中文

庭院样例有七个代价相同的最优排序，其中三个把墙排在地面之前，四个相反。只看一个结果会遗漏这种分歧。TrenchOrder 用于复核小范围的考古地层先后记录。它保留固定关系，将违反记录的权重之和降到最低。任选两个单元，即可比较两种方向的最低代价、具体排序和各自违反的记录。若某方向不可行，网页会列出阻止它的固定关系链。

用 Node 24 运行 `node cli.mjs demo`，无需安装依赖。也可在源码目录运行 `python3 -m http.server 3000 --bind 127.0.0.1`，在浏览器打开 http://127.0.0.1:3000/ 并切换到简体中文。计算在浏览器内完成，刷新会恢复示例，请先保存输入。

- 用方向键或点击矩阵，查看行单元早于列单元时的结果。Wall 与 Floor 两种方向的最低代价都是 5。
- 在原始记录中选择 Silt → Fill。坚持这一方向，最低代价从 5 升到 9。编辑记录，将该行权重从 2 改为 6，两种方向以代价 9 打平，分别对应 17 和 7 个最优排序。改为 7 后，只剩 Silt 在前的排序最优。
- 编号区用英文逗号分隔 2–18 个不同编号，区分大小写。每个编号最多 12 个英文字母、数字、短横线或下划线，以字母或数字开头。最多 120 行记录，每行按“较早单元,较晚单元,权重”填写。未知关系留空。每个方向限一行，允许方向相反的记录。固定关系用 ! 表示，JSON 中用 0。其余权重为 1–999 的整数。固定关系成环时停止并列出环路。
- 上文命令可生成和核对 JSON，导出 CSV，运行单测、穷举及基准。每对关系的代价指指定方向后的最低代价，计数只含达到全局最优的排序。CSV 还给出额外代价、冲突记录和单独调整该权重时的平局值。空白表示没有可编辑的平局值。表格软件请将编号与计数按文本导入。

576 个合成案例中，精确法分别有 136 个和 30 个案例优于贪心切环和多起点插入优化，其余持平。精确法中位耗时较长。样例和测试均为合成数据，未验证实际发掘效果。完整排序数不代表概率或独立纠错方案数。权重由使用者设定，关联证据可能重复计分，选区以外的约束可能改变结论。本工具不推断年代、同时性或记录真伪。请先核查原始记录。详见[技术报告](REPORT.md)。采用 MIT 许可。
