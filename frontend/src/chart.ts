import * as d3 from 'd3';
import type { ChartPoint } from './data';

interface ChartOptions {
  container: HTMLElement;
  data: ChartPoint[];
  userLabel: string;
}

export function renderChart({ container, data, userLabel }: ChartOptions) {
  // Clear previous render
  container.innerHTML = '';

  if (data.length === 0) {
    container.innerHTML = '<div class="empty-state">No data yet</div>';
    return;
  }

  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip';
  container.appendChild(tooltip);

  const margin = { top: 10, right: 20, bottom: 40, left: 40 };
  const totalW = container.clientWidth || 700;
  const totalH = container.clientHeight || 300;
  const w = totalW - margin.left - margin.right;
  const h = totalH - margin.top - margin.bottom;

  const svg = d3
    .select(container)
    .append('svg')
    .attr('width', totalW)
    .attr('height', totalH)
    .attr('viewBox', `0 0 ${totalW} ${totalH}`)
    .style('overflow', 'visible');

  const g = svg
    .append('g')
    .attr('transform', `translate(${margin.left},${margin.top})`);

  // Scales
  const parseDate = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const xScale = d3
    .scaleTime()
    .domain(d3.extent(data, d => parseDate(d.date)) as [Date, Date])
    .range([0, w]);

  const yMax = Math.max(d3.max(data, d => d.played) ?? 1, 1);
  const yScale = d3.scaleLinear().domain([0, yMax]).nice().range([h, 0]);

  // Grid lines
  g.append('g')
    .attr('class', 'chart-grid')
    .call(
      d3.axisLeft(yScale)
        .tickSize(-w)
        .tickFormat(() => '')
        .ticks(5)
    )
    .select('.domain')
    .remove();

  // Axes
  g.append('g')
    .attr('class', 'chart-axis')
    .attr('transform', `translate(0,${h})`)
    .call(
      d3.axisBottom(xScale)
        .ticks(Math.min(data.length, 8))
        .tickFormat(d => {
          const dt = d as Date;
          return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        })
    );

  g.append('g')
    .attr('class', 'chart-axis')
    .call(d3.axisLeft(yScale).ticks(5));

  // Lines
  const lineWins = d3
    .line<ChartPoint>()
    .x(d => xScale(parseDate(d.date)))
    .y(d => yScale(d.wins))
    .curve(d3.curveMonotoneX);

  const linePlayed = d3
    .line<ChartPoint>()
    .x(d => xScale(parseDate(d.date)))
    .y(d => yScale(d.played))
    .curve(d3.curveMonotoneX);

  g.append('path')
    .datum(data)
    .attr('class', 'chart-line played')
    .attr('d', linePlayed);

  g.append('path')
    .datum(data)
    .attr('class', 'chart-line wins')
    .attr('d', lineWins);

  // Dots + tooltip interaction
  const showTip = (event: MouseEvent, d: ChartPoint, type: 'wins' | 'played') => {
    const label = type === 'wins'
      ? `${userLabel} wins: ${d.wins}`
      : `Total games: ${d.played}`;
    tooltip.textContent = `${d.date}  ·  ${label}`;
    tooltip.style.opacity = '1';
    tooltip.style.left = `${event.offsetX + 10}px`;
    tooltip.style.top  = `${event.offsetY - 28}px`;
  };
  const hideTip = () => { tooltip.style.opacity = '0'; };

  const addDots = (type: 'wins' | 'played') => {
    g.selectAll(`.chart-dot.${type}`)
      .data(data)
      .enter()
      .append('circle')
      .attr('class', `chart-dot ${type}`)
      .attr('cx', d => xScale(parseDate(d.date)))
      .attr('cy', d => yScale(type === 'wins' ? d.wins : d.played))
      .attr('r', 4)
      .on('mousemove', (e: MouseEvent, d) => showTip(e, d as ChartPoint, type))
      .on('mouseleave', hideTip);
  };

  addDots('played');
  addDots('wins');
}
