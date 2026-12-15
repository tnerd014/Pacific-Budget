import JSZip from "jszip";

export interface DashboardChartSpec {
  includeMatrixCharts: boolean;
  includeCategoryChart: boolean;
  categoryRowCount: number;
  selectedYear: number;
  periodLabel: string;
}

const DOUGHNUT_COLORS = [
  "0EA5E9", // Sky
  "10B981", // Emerald
  "F59E0B", // Amber
  "F43F5E", // Rose
  "8B5CF6", // Violet
  "EC4899", // Pink
  "14B8A6", // Teal
  "64748B", // Slate
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildColumnChartXml(opts: {
  title: string;
  categoriesFormula: string;
  series: Array<{
    name: string;
    formula: string;
    colorHex: string;
  }>;
}): string {
  const seriesXml = opts.series
    .map(
      (s, idx) => `
      <c:ser>
        <c:idx val="${idx}"/>
        <c:order val="${idx}"/>
        <c:tx><c:v>${escapeXml(s.name)}</c:v></c:tx>
        <c:spPr>
          <a:solidFill><a:srgbClr val="${s.colorHex}"/></a:solidFill>
          <a:ln><a:noFill/></a:ln>
        </c:spPr>
        <c:invertIfNegative val="0"/>
        <c:cat>
          <c:strRef><c:f>${escapeXml(opts.categoriesFormula)}</c:f></c:strRef>
        </c:cat>
        <c:val>
          <c:numRef><c:f>${escapeXml(s.formula)}</c:f></c:numRef>
        </c:val>
      </c:ser>`
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:date1904 val="0"/>
  <c:lang val="en-US"/>
  <c:roundedCorners val="1"/>
  <c:spPr>
    <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
    <a:ln w="12700"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
  </c:spPr>
  <c:chart>
    <c:title>
      <c:tx>
        <c:rich>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p>
            <a:pPr><a:defRPr sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:defRPr></a:pPr>
            <a:r><a:rPr lang="en-US" sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>${escapeXml(opts.title)}</a:t></a:r>
          </a:p>
        </c:rich>
      </c:tx>
      <c:overlay val="0"/>
    </c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:barChart>
        <c:barDir val="col"/>
        <c:grouping val="clustered"/>
        <c:varyColors val="0"/>
        ${seriesXml}
        <c:gapWidth val="120"/>
        <c:overlap val="-15"/>
        <c:axId val="1001"/>
        <c:axId val="1002"/>
      </c:barChart>
      <c:catAx>
        <c:axId val="1001"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="b"/>
        <c:numFmt formatCode="General" sourceLinked="1"/>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>
        <c:crossAx val="1002"/>
        <c:crosses val="autoZero"/>
        <c:auto val="1"/>
        <c:lblAlgn val="ctr"/>
        <c:lblOffset val="100"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="1002"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="l"/>
        <c:majorGridlines>
          <c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr>
        </c:majorGridlines>
        <c:numFmt formatCode="#,##0" sourceLinked="0"/>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln><a:noFill/></a:ln></c:spPr>
        <c:crossAx val="1001"/>
        <c:crosses val="autoZero"/>
        <c:crossBetween val="between"/>
      </c:valAx>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="t"/>
      <c:overlay val="0"/>
    </c:legend>
    <c:plotVisOnly val="1"/>
    <c:dispBlanksAs val="gap"/>
  </c:chart>
</c:chartSpace>`;
}

function buildDoughnutChartXml(opts: {
  title: string;
  categoriesFormula: string;
  valuesFormula: string;
  sliceCount: number;
}): string {
  const dPtXml = Array.from({ length: opts.sliceCount }, (_, idx) => {
    const color = DOUGHNUT_COLORS[idx % DOUGHNUT_COLORS.length];
    return `<c:dPt><c:idx val="${idx}"/><c:invertIfNegative val="0"/><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:date1904 val="0"/>
  <c:lang val="en-US"/>
  <c:roundedCorners val="1"/>
  <c:spPr>
    <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
    <a:ln w="12700"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
  </c:spPr>
  <c:chart>
    <c:title>
      <c:tx>
        <c:rich>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p>
            <a:pPr><a:defRPr sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:defRPr></a:pPr>
            <a:r><a:rPr lang="en-US" sz="1200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>${escapeXml(opts.title)}</a:t></a:r>
          </a:p>
        </c:rich>
      </c:tx>
      <c:overlay val="0"/>
    </c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:doughnutChart>
        <c:varyColors val="1"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          <c:tx><c:v>Categories</c:v></c:tx>
          ${dPtXml}
          <c:dLbls>
            <c:showLegendKey val="0"/>
            <c:showVal val="0"/>
            <c:showCatName val="0"/>
            <c:showSerName val="0"/>
            <c:showPercent val="1"/>
            <c:showBubbleSize val="0"/>
            <c:showLeaderLines val="1"/>
          </c:dLbls>
          <c:cat>
            <c:strRef><c:f>${escapeXml(opts.categoriesFormula)}</c:f></c:strRef>
          </c:cat>
          <c:val>
            <c:numRef><c:f>${escapeXml(opts.valuesFormula)}</c:f></c:numRef>
          </c:val>
        </c:ser>
        <c:firstSliceAng val="0"/>
        <c:holeSize val="55"/>
      </c:doughnutChart>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="b"/>
      <c:overlay val="0"/>
    </c:legend>
    <c:plotVisOnly val="1"/>
  </c:chart>
</c:chartSpace>`;
}

interface ChartAnchor {
  id: number;
  name: string;
  rId: string;
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
}

function buildDrawingXml(anchors: ChartAnchor[]): string {
  const frames = anchors
    .map(
      (a) => `
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>${a.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>${a.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr>
        <xdr:cNvPr id="${a.id}" name="${escapeXml(a.name)}"/>
        <xdr:cNvGraphicFramePr/>
      </xdr:nvGraphicFramePr>
      <xdr:xfrm>
        <a:off x="0" y="0"/>
        <a:ext cx="0" cy="0"/>
      </xdr:xfrm>
      <a:graphic>
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
          <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${a.rId}"/>
        </a:graphicData>
      </a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>`
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
${frames}
</xdr:wsDr>`;
}

export async function enhanceDashboardWorkbook(
  rawBuffer: ArrayBuffer | Uint8Array,
  spec: DashboardChartSpec
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(rawBuffer);

  // 1. Style sheet1.xml (Dashboard): turn off gridlines & add emerald-teal tab color
  const sheetPath = "xl/worksheets/sheet1.xml";
  let sheetXml = await zip.file(sheetPath)?.async("text");
  if (!sheetXml) {
    return rawBuffer instanceof Uint8Array ? rawBuffer : new Uint8Array(rawBuffer);
  }

  // Ensure xmlns:r is present on <worksheet>
  if (!sheetXml.includes("xmlns:r=")) {
    sheetXml = sheetXml.replace(
      "<worksheet ",
      '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    );
  }

  // Add tab color if missing
  if (!sheetXml.includes("<sheetPr")) {
    sheetXml = sheetXml.replace(
      /(<worksheet[^>]*>)/,
      '$1<sheetPr><tabColor rgb="FF0F766E"/></sheetPr>'
    );
  }

  // Hide gridlines on Dashboard sheet
  if (sheetXml.includes("<sheetViews>")) {
    sheetXml = sheetXml.replace(
      /<sheetView\b([^>]*?)showGridLines="1"([^>]*?)\/>/g,
      '<sheetView$1showGridLines="0"$2/>'
    );
    if (!sheetXml.includes("showGridLines=")) {
      sheetXml = sheetXml.replace(
        "<sheetView ",
        '<sheetView showGridLines="0" '
      );
    }
  } else {
    sheetXml = sheetXml.replace(
      "<sheetData>",
      '<sheetViews><sheetView showGridLines="0" tabSelected="1" workbookViewId="0"/></sheetViews><sheetData>'
    );
  }

  // 2. Build native Excel charts if matrix/category sheets exist
  const charts: Array<{ file: string; xml: string; anchor: ChartAnchor }> = [];

  if (spec.includeMatrixCharts) {
    charts.push({
      file: "xl/charts/chart1.xml",
      xml: buildColumnChartXml({
        title: `${spec.selectedYear} Monthly Income vs. Expenses & Net Cashflow`,
        categoriesFormula: "'12-Month Matrix'!$A$6:$A$17",
        series: [
          { name: "Income", formula: "'12-Month Matrix'!$C$6:$C$17", colorHex: "10B981" },
          { name: "Expenses", formula: "'12-Month Matrix'!$D$6:$D$17", colorHex: "F43F5E" },
          { name: "Net Cashflow", formula: "'12-Month Matrix'!$E$6:$E$17", colorHex: "3B82F6" },
        ],
      }),
      anchor: {
        id: 2,
        name: "MonthlyCashflowChart",
        rId: "rId1",
        fromCol: 1, // B
        fromRow: 8, // Row 9
        toCol: 9, // J (exclusive edge -> spans B..I)
        toRow: 25, // Row 26 (spans 9..25)
      },
    });
  }

  if (spec.includeCategoryChart && spec.categoryRowCount > 0) {
    const sliceCount = Math.min(8, spec.categoryRowCount);
    const catEndRow = 5 + sliceCount;
    charts.push({
      file: "xl/charts/chart2.xml",
      xml: buildDoughnutChartXml({
        title: `Category Share (${spec.periodLabel})`,
        categoriesFormula: `'Category Breakdown'!$B$6:$B$${catEndRow}`,
        valuesFormula: `'Category Breakdown'!$D$6:$D$${catEndRow}`,
        sliceCount,
      }),
      anchor: {
        id: 3,
        name: "CategoryDoughnutChart",
        rId: `rId${charts.length + 1}`,
        fromCol: 10, // K
        fromRow: 8, // Row 9
        toCol: 15, // P (spans K..O)
        toRow: 25,
      },
    });
  }

  if (spec.includeMatrixCharts) {
    charts.push({
      file: "xl/charts/chart3.xml",
      xml: buildColumnChartXml({
        title: `${spec.selectedYear} Expense Budget Allowance vs. Actual Spending`,
        categoriesFormula: "'12-Month Matrix'!$A$6:$A$17",
        series: [
          { name: "Expense Budget", formula: "'12-Month Matrix'!$F$6:$F$17", colorHex: "64748B" },
          { name: "Actual Expenses", formula: "'12-Month Matrix'!$D$6:$D$17", colorHex: "F43F5E" },
        ],
      }),
      anchor: {
        id: 4,
        name: "BudgetVsActualChart",
        rId: `rId${charts.length + 1}`,
        fromCol: 1, // B
        fromRow: 39, // Row 40
        toCol: 15, // P (spans B..O)
        toRow: 55,
      },
    });
  }

  if (charts.length > 0) {
    for (const ch of charts) {
      zip.file(ch.file, ch.xml);
    }

    zip.file(
      "xl/drawings/drawing1.xml",
      buildDrawingXml(charts.map((c) => c.anchor))
    );

    const drawingRels = charts
      .map(
        (c) =>
          `<Relationship Id="${c.anchor.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../${c.file.replace(/^xl\//, "")}"/>`
      )
      .join("");
    zip.file(
      "xl/drawings/_rels/drawing1.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${drawingRels}
</Relationships>`
    );

    const sheetRelsPath = "xl/worksheets/_rels/sheet1.xml.rels";
    const existingSheetRels = await zip.file(sheetRelsPath)?.async("text");
    const drawingRelId = "rIdDrawing1";
    const relTag = `<Relationship Id="${drawingRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>`;
    if (existingSheetRels) {
      zip.file(
        sheetRelsPath,
        existingSheetRels.replace("</Relationships>", `${relTag}</Relationships>`)
      );
    } else {
      zip.file(
        sheetRelsPath,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relTag}</Relationships>`
      );
    }

    if (!sheetXml.includes("<drawing ")) {
      if (sheetXml.includes("<extLst")) {
        sheetXml = sheetXml.replace("<extLst", `<drawing r:id="${drawingRelId}"/><extLst`);
      } else {
        sheetXml = sheetXml.replace("</worksheet>", `<drawing r:id="${drawingRelId}"/></worksheet>`);
      }
    }

    const ctPath = "[Content_Types].xml";
    let ctXml = await zip.file(ctPath)?.async("text");
    if (ctXml) {
      let overrides = "";
      if (!ctXml.includes("/xl/drawings/drawing1.xml")) {
        overrides += `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;
      }
      for (const ch of charts) {
        const partName = `/${ch.file}`;
        if (!ctXml.includes(partName)) {
          overrides += `<Override PartName="${partName}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`;
        }
      }
      if (overrides) {
        ctXml = ctXml.replace("</Types>", `${overrides}</Types>`);
        zip.file(ctPath, ctXml);
      }
    }
  }

  zip.file(sheetPath, sheetXml);

  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}
