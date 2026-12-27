// Stands in for chart.js in the bundle (see `stubChartJs` in esbuild.config.mjs). pptxviewjs draws the charts
// of a PPTX file with it, and Pandoc writes none. For a chart from a reference document, pptxviewjs catches
// this error, and draws a box with the title of the chart instead.
function Chart() {
    throw new Error('The preview does not draw charts.');
}

Chart.register = function () {};

export { Chart };
export default Chart;
