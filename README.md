# FleetPulse — Smart Vehicle Management System

A modern, responsive **Smart Vehicle Management System** web application built with **HTML5, CSS3, and modular Vanilla JavaScript**, featuring Indian fleet logistics data, an interactive India highway route tracker map, Canvas analytics charts, Web Audio UI/telemetry sounds, and full Light/Dark Mode support.

## Features

- **Dashboard**: Real-time KPIs (Total Vehicles, Active Vehicles, Under Maintenance, Fleet Efficiency), weekly mileage chart, recent vehicle activity feed, recent trips with quick trip logging, and maintenance alerts.
- **Live Fleet Map & Route Tracker**: Interactive pan/zoom SVG map of India featuring National Highway corridors (`NH-48`, `NH-44`, `NH-19`, `NH-16`, `NH-53`), state boundaries, 23 cities/ports/EV hubs, directional vehicle markers, multi-waypoint curved routes, hover telemetry cards, and live GPS simulation.
- **Vehicle Management**: Add, edit, and delete vehicles (with confirmation dialogs), search, status/fuel filters, odometer tracking, and color-coded fuel/battery meters.
- **Driver Management**: Onboard, edit, and remove drivers, assign/reassign vehicles, filter by availability (`Available`, `On Trip`, `Off Duty`), and view driver activity logs.
- **Maintenance Management**: Schedule and edit servicing, track upcoming vs. completed service history, mark services complete, and view automated overdue/due-soon/low-fuel reminders.
- **Reports & Analytics**: Interactive HTML5 Canvas charts (Vehicle Usage, Fuel Consumption, Maintenance Expenses, Fleet Performance) with time-range filtering and CSV export.
- **Settings & Dark Mode**: Dedicated Appearance settings with a persistent **Dark Mode** toggle (`localStorage`), theme preview cards, **UI & Telemetry Sounds** toggle (Web Audio API), distance units (`km`/`mi`), currency (`₹`, `$`, `€`, `£`), and demo data reset.

## Getting Started

1. Clone the repository:
   ```bash
   git clone https://github.com/Vishal-h06/smart-vehicle-management.git
   cd smart-vehicle-management
   ```
2. Open `index.html` directly in your browser, or start a local server:
   ```bash
   python -m http.server 8123
   ```
   Then visit `http://localhost:8123`.

## Project Structure

```text
smart-vehicle-management/
├── index.html          # Application layout, views, and modals
├── css/
│   ├── variables.css   # Light & Dark mode CSS custom properties
│   └── styles.css      # Responsive SaaS styles & animations
└── js/
    ├── sound.js        # Web Audio API UI & telemetry sound engine
    ├── store.js        # localStorage-backed persistent state & seed data
    ├── ui.js           # Toasts, modals, confirm dialogs, formatters
    ├── charts.js       # Theme-aware HTML5 Canvas charts
    ├── livemap.js      # Detailed India map & route tracker
    └── app.js          # Application controller & event bindings
```
