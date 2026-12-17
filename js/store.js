/* ==========================================================================
   FleetPulse Persistent Data Store (localStorage-backed)
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'fleetpulse_state_in_v3';
  const THEME_KEY = 'fleetpulse_theme';

  function offsetDate(daysOffset) {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    return d.toISOString().split('T')[0];
  }

  function createSeedState() {
    return {
      profile: {
        name: 'Rohan Deshmukh',
        role: 'Fleet Operations Lead',
        email: 'rohan.deshmukh@fleetpulse.in'
      },
      preferences: {
        distanceUnit: 'km',
        currency: '₹',
        lowFuelThreshold: 20,
        reminderLeadDays: 14
      },
      vehicles: [
        {
          id: 'veh-1',
          name: 'Tata Ace Gold 01',
          model: 'Tata Ace Gold Diesel',
          registration: 'MH-12-TR-4092',
          fuelType: 'Diesel',
          status: 'Active',
          mileage: 48240,
          fuelLevel: 82,
          assignedDriverId: 'drv-1',
          telemetry: {
            location: 'Mumbai–Pune Expressway, Lonavala',
            speed: 64,
            eta: '1h 15m',
            routeName: 'Pune Chakan Hub → Mumbai JNPT',
            origin: { name: 'Pune', lat: 18.5204, lng: 73.8567 },
            destination: { name: 'Mumbai JNPT', lat: 18.9498, lng: 72.9512 },
            progress: 0.56
          }
        },
        {
          id: 'veh-2',
          name: 'Tata Ace EV 04',
          model: 'Tata Ace EV 1000',
          registration: 'KA-01-EV-8821',
          fuelType: 'Electric',
          status: 'Active',
          mileage: 19450,
          fuelLevel: 91,
          assignedDriverId: 'drv-2',
          telemetry: {
            location: 'NH-44, Electronic City Phase 2',
            speed: 52,
            eta: '42m',
            routeName: 'Bengaluru Peenya → Hosur Hub',
            origin: { name: 'Bengaluru', lat: 13.0285, lng: 77.5197 },
            destination: { name: 'Hosur', lat: 12.7409, lng: 77.8253 },
            progress: 0.62
          }
        },
        {
          id: 'veh-3',
          name: 'Force Traveller 02',
          model: 'Force Traveller 3350',
          registration: 'DL-01-VC-2319',
          fuelType: 'Diesel',
          status: 'Maintenance',
          mileage: 86320,
          fuelLevel: 44,
          assignedDriverId: null,
          telemetry: {
            location: 'Okhla Service Bay #2, New Delhi',
            speed: 0,
            eta: 'In Service',
            routeName: 'Delhi Commercial Motors',
            origin: { name: 'New Delhi', lat: 28.5355, lng: 77.2732 },
            destination: { name: 'New Delhi', lat: 28.5355, lng: 77.2732 },
            progress: 1
          }
        },
        {
          id: 'veh-4',
          name: 'Innova Hycross Fleet',
          model: 'Toyota Innova Hycross',
          registration: 'MH-02-FP-7710',
          fuelType: 'Hybrid',
          status: 'Active',
          mileage: 32910,
          fuelLevel: 67,
          assignedDriverId: 'drv-3',
          telemetry: {
            location: 'Eastern Express Hwy, Thane',
            speed: 58,
            eta: '28m',
            routeName: 'Andheri Depot → Bhiwandi Park',
            origin: { name: 'Mumbai', lat: 19.1136, lng: 72.8697 },
            destination: { name: 'Bhiwandi', lat: 19.2813, lng: 73.0483 },
            progress: 0.48
          }
        },
        {
          id: 'veh-5',
          name: 'BharatBenz Heavy 07',
          model: 'BharatBenz 2823R',
          registration: 'GJ-05-BT-9104',
          fuelType: 'Diesel',
          status: 'Active',
          mileage: 112400,
          fuelLevel: 18,
          assignedDriverId: 'drv-4',
          telemetry: {
            location: 'NH-48 Corridor, near Vadodara',
            speed: 71,
            eta: '2h 10m',
            routeName: 'Surat Hazira → Ahmedabad Sanand',
            origin: { name: 'Surat', lat: 21.1702, lng: 72.8311 },
            destination: { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714 },
            progress: 0.54
          }
        },
        {
          id: 'veh-6',
          name: 'Bolero Pik-Up 12',
          model: 'Mahindra Bolero Pik-Up 1.7T',
          registration: 'TN-09-MK-5538',
          fuelType: 'Diesel',
          status: 'Idle',
          mileage: 27800,
          fuelLevel: 54,
          assignedDriverId: null,
          telemetry: {
            location: 'Guindy Logistics Depot, Chennai',
            speed: 0,
            eta: 'Parked',
            routeName: 'Standby at Chennai Hub',
            origin: { name: 'Chennai', lat: 13.0067, lng: 80.2206 },
            destination: { name: 'Chennai', lat: 13.0067, lng: 80.2206 },
            progress: 0
          }
        },
        {
          id: 'veh-7',
          name: 'Ashok Leyland Dost+',
          model: 'Ashok Leyland Dost+ XL',
          registration: 'TS-07-AL-6205',
          fuelType: 'Diesel',
          status: 'Maintenance',
          mileage: 94150,
          fuelLevel: 35,
          assignedDriverId: null,
          telemetry: {
            location: 'Deccan Fleet Service Hub, Hyderabad',
            speed: 0,
            eta: 'In Service',
            routeName: 'Scheduled Tune-Up',
            origin: { name: 'Hyderabad', lat: 17.385, lng: 78.4867 },
            destination: { name: 'Hyderabad', lat: 17.385, lng: 78.4867 },
            progress: 1
          }
        },
        {
          id: 'veh-8',
          name: 'Mahindra Zor EV 05',
          model: 'Mahindra Treo Zor Cargo',
          registration: 'KA-05-MZ-3347',
          fuelType: 'Electric',
          status: 'Active',
          mileage: 14680,
          fuelLevel: 76,
          assignedDriverId: 'drv-5',
          telemetry: {
            location: 'Outer Ring Road, Marathahalli',
            speed: 44,
            eta: '35m',
            routeName: 'Whitefield Hub → Electronic City',
            origin: { name: 'Whitefield', lat: 12.9698, lng: 77.75 },
            destination: { name: 'Electronic City', lat: 12.8399, lng: 77.677 },
            progress: 0.42
          }
        }
      ],
      drivers: [
        {
          id: 'drv-1',
          name: 'Rajesh Kulkarni',
          phone: '+91 98220 45128',
          license: 'MH12 20180041920',
          availability: 'On Trip',
          assignedVehicleId: 'veh-1',
          tripsCompleted: 142,
          safetyScore: 98,
          lastActivity: 'Departed Pune Chakan Hub → Mumbai JNPT'
        },
        {
          id: 'drv-2',
          name: 'Ananya Iyer',
          phone: '+91 98450 73291',
          license: 'KA01 20200018432',
          availability: 'On Trip',
          assignedVehicleId: 'veh-2',
          tripsCompleted: 98,
          safetyScore: 99,
          lastActivity: 'EV charge completed at Electronic City Bay 04 (91%)'
        },
        {
          id: 'drv-3',
          name: 'Vikram Singhania',
          phone: '+91 98112 51984',
          license: 'DL04 20170092114',
          availability: 'Available',
          assignedVehicleId: 'veh-4',
          tripsCompleted: 116,
          safetyScore: 96,
          lastActivity: 'Completed Bhiwandi Logistics Park route'
        },
        {
          id: 'drv-4',
          name: 'Sunita Patel',
          phone: '+91 98250 60422',
          license: 'GJ05 20160033918',
          availability: 'On Trip',
          assignedVehicleId: 'veh-5',
          tripsCompleted: 204,
          safetyScore: 97,
          lastActivity: 'Low fuel alert acknowledged near Vadodara NH-48 (18%)'
        },
        {
          id: 'drv-5',
          name: 'Arjun Nair',
          phone: '+91 99460 89011',
          license: 'KL07 20210065029',
          availability: 'Available',
          assignedVehicleId: 'veh-8',
          tripsCompleted: 74,
          safetyScore: 95,
          lastActivity: 'Pre-trip safety & tyre inspection passed'
        },
        {
          id: 'drv-6',
          name: 'Karthik Subramanian',
          phone: '+91 98401 32177',
          license: 'TN09 20190050119',
          availability: 'Off Duty',
          assignedVehicleId: null,
          tripsCompleted: 89,
          safetyScore: 98,
          lastActivity: 'Shift ended • Vehicle parked at Guindy Depot'
        }
      ],
      maintenance: [
        {
          id: 'mnt-1',
          vehicleId: 'veh-3',
          serviceType: 'Brake Inspection',
          scheduledDate: offsetDate(-2),
          provider: 'Delhi Commercial Motors, Okhla',
          cost: 12500,
          status: 'In Progress',
          notes: 'Front brake pad & hydraulic caliper overhaul underway'
        },
        {
          id: 'mnt-2',
          vehicleId: 'veh-7',
          serviceType: 'Engine Tune-Up',
          scheduledDate: offsetDate(0),
          provider: 'Deccan Fleet Service Hub, Hyderabad',
          cost: 16800,
          status: 'Scheduled',
          notes: 'Fuel injector cleaning + clutch plate inspection'
        },
        {
          id: 'mnt-3',
          vehicleId: 'veh-5',
          serviceType: 'Oil & Filter Change',
          scheduledDate: offsetDate(4),
          provider: 'Western Express Truck Care, Surat',
          cost: 9400,
          status: 'Scheduled',
          notes: '1,10,000 km milestone preventive service'
        },
        {
          id: 'mnt-4',
          vehicleId: 'veh-1',
          serviceType: 'Tire Rotation & Alignment',
          scheduledDate: offsetDate(9),
          provider: 'Sahyadri Auto Care, Pune',
          cost: 4200,
          status: 'Scheduled',
          notes: 'Quarterly wheel alignment & tyre tread check'
        },
        {
          id: 'mnt-5',
          vehicleId: 'veh-2',
          serviceType: 'Battery & EV Diagnostics',
          scheduledDate: offsetDate(-14),
          provider: 'Tata Commercial EV Hub, Bengaluru',
          cost: 6500,
          status: 'Completed',
          notes: 'HV battery thermal management & BMS check passed 100%'
        },
        {
          id: 'mnt-6',
          vehicleId: 'veh-4',
          serviceType: 'Annual Safety Inspection',
          scheduledDate: offsetDate(-25),
          provider: 'Mumbai West Authorized Fleet Care',
          cost: 4800,
          status: 'Completed',
          notes: 'PUC emission & fitness certificate renewed for 12 months'
        },
        {
          id: 'mnt-7',
          vehicleId: 'veh-6',
          serviceType: 'Oil & Filter Change',
          scheduledDate: offsetDate(-38),
          provider: 'Chennai Highway Service Station',
          cost: 5200,
          status: 'Completed',
          notes: 'Synthetic engine oil, air filter & coolant top-up'
        }
      ],
      trips: [
        {
          id: 'trp-1',
          vehicleId: 'veh-1',
          driverId: 'drv-1',
          route: 'Pune Chakan Hub → Mumbai JNPT',
          distance: 148,
          status: 'In Progress',
          date: offsetDate(0)
        },
        {
          id: 'trp-2',
          vehicleId: 'veh-2',
          driverId: 'drv-2',
          route: 'Bengaluru Peenya → Hosur Hub',
          distance: 64,
          status: 'In Progress',
          date: offsetDate(0)
        },
        {
          id: 'trp-3',
          vehicleId: 'veh-4',
          driverId: 'drv-3',
          route: 'Andheri Depot → Bhiwandi Park',
          distance: 42,
          status: 'Completed',
          date: offsetDate(-1)
        },
        {
          id: 'trp-4',
          vehicleId: 'veh-5',
          driverId: 'drv-4',
          route: 'Surat Hazira → Ahmedabad Sanand',
          distance: 268,
          status: 'Completed',
          date: offsetDate(-1)
        },
        {
          id: 'trp-5',
          vehicleId: 'veh-8',
          driverId: 'drv-5',
          route: 'Whitefield Hub → Electronic City',
          distance: 29,
          status: 'Completed',
          date: offsetDate(-2)
        }
      ],
      activities: [
        {
          id: 'act-1',
          title: 'Low fuel alert on BharatBenz Heavy 07',
          desc: 'Fuel level dropped to 18% near Vadodara NH-48 corridor',
          tone: 'amber',
          time: '12 mins ago'
        },
        {
          id: 'act-2',
          title: 'Tata Ace EV 04 dispatched',
          desc: 'Ananya Iyer started Bengaluru Peenya → Hosur Hub route',
          tone: 'blue',
          time: '38 mins ago'
        },
        {
          id: 'act-3',
          title: 'Brake service started on Force Traveller 02',
          desc: 'Checked in at Delhi Commercial Motors, Okhla bay #2',
          tone: 'red',
          time: '2 hours ago'
        },
        {
          id: 'act-4',
          title: 'Trip completed by Innova Hycross Fleet',
          desc: 'Vikram Singhania logged 42 km with 97% efficiency score',
          tone: 'green',
          time: '5 hours ago'
        }
      ],
      notifications: [
        {
          id: 'ntf-1',
          title: 'Overdue Maintenance Alert',
          message: 'Force Traveller 02 (DL-01-VC-2319) brake inspection passed scheduled date.',
          type: 'danger',
          time: '15 mins ago',
          read: false
        },
        {
          id: 'ntf-2',
          title: 'Low Fuel Warning',
          message: 'BharatBenz Heavy 07 (GJ-05-BT-9104) is at 18% fuel capacity (below 20% threshold).',
          type: 'warning',
          time: '28 mins ago',
          read: false
        },
        {
          id: 'ntf-3',
          title: 'Service Due Today',
          message: 'Ashok Leyland Dost+ has Engine Tune-Up scheduled today at Deccan Fleet Service Hub.',
          type: 'info',
          time: '2 hours ago',
          read: false
        },
        {
          id: 'ntf-4',
          title: 'EV Telemetry Synced',
          message: 'Tata Ace EV & Mahindra Zor units completed overnight charging diagnostics.',
          type: 'success',
          time: 'Yesterday',
          read: true
        }
      ]
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createSeedState();
      const parsed = JSON.parse(raw);
      return Object.assign(createSeedState(), parsed);
    } catch (err) {
      return createSeedState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to persist state to localStorage', err);
    }
  }

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const Store = {
    getState() {
      return state;
    },

    getTheme() {
      try {
        return localStorage.getItem(THEME_KEY) || 'light';
      } catch (e) {
        return 'light';
      }
    },

    setTheme(theme) {
      const normalized = theme === 'dark' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', normalized);
      try {
        localStorage.setItem(THEME_KEY, normalized);
      } catch (e) {
        // Ignore storage errors
      }
      return normalized;
    },

    resetDemoData() {
      state = createSeedState();
      saveState();
      return state;
    },

    addActivity(title, desc, tone = 'blue') {
      state.activities.unshift({
        id: uid('act'),
        title,
        desc,
        tone,
        time: 'Just now'
      });
      if (state.activities.length > 20) state.activities.length = 20;
      saveState();
    },

    addNotification(title, message, type = 'info') {
      state.notifications.unshift({
        id: uid('ntf'),
        title,
        message,
        type,
        time: 'Just now',
        read: false
      });
      if (state.notifications.length > 25) state.notifications.length = 25;
      saveState();
    },

    markNotificationRead(id) {
      const item = state.notifications.find((n) => n.id === id);
      if (item) {
        item.read = true;
        saveState();
      }
    },

    markAllNotificationsRead() {
      state.notifications.forEach((n) => {
        n.read = true;
      });
      saveState();
    },

    updateProfile(profileData) {
      state.profile = { ...state.profile, ...profileData };
      saveState();
    },

    updatePreferences(prefs) {
      state.preferences = { ...state.preferences, ...prefs };
      saveState();
    },

    // Vehicles CRUD
    saveVehicle(payload, editId = null) {
      if (editId) {
        const idx = state.vehicles.findIndex((v) => v.id === editId);
        if (idx !== -1) {
          state.vehicles[idx] = { ...state.vehicles[idx], ...payload };
          this.addActivity(`Updated vehicle ${payload.name}`, `${payload.model} (${payload.registration})`, 'blue');
        }
      } else {
        const hubs = [
          { name: 'Pune', lat: 18.5204, lng: 73.8567, dest: 'Mumbai', dLat: 19.076, dLng: 72.8777 },
          { name: 'Jaipur', lat: 26.9124, lng: 75.7873, dest: 'Delhi NCR', dLat: 28.6139, dLng: 77.209 },
          { name: 'Nagpur', lat: 21.1458, lng: 79.0882, dest: 'Hyderabad', dLat: 17.385, dLng: 78.4867 },
          { name: 'Kolkata', lat: 22.5726, lng: 88.3639, dest: 'Bhubaneswar', dLat: 20.2961, dLng: 85.8245 }
        ];
        const hub = hubs[state.vehicles.length % hubs.length];
        const newVeh = {
          id: uid('veh'),
          assignedDriverId: null,
          telemetry: {
            location: `${hub.name} Logistics Hub`,
            speed: payload.status === 'Active' ? 54 : 0,
            eta: payload.status === 'Active' ? '1h 45m' : payload.status,
            routeName: `${hub.name} → ${hub.dest}`,
            origin: { name: hub.name, lat: hub.lat, lng: hub.lng },
            destination: { name: hub.dest, lat: hub.dLat, lng: hub.dLng },
            progress: payload.status === 'Active' ? 0.25 : 0
          },
          ...payload
        };
        state.vehicles.unshift(newVeh);
        this.addActivity(`Added vehicle ${newVeh.name}`, `${newVeh.model} • ${newVeh.registration}`, 'green');
        this.addNotification('New Vehicle Added', `${newVeh.name} (${newVeh.registration}) is now registered in FleetPulse.`, 'success');
      }
      saveState();
    },

    deleteVehicle(id) {
      const veh = state.vehicles.find((v) => v.id === id);
      if (!veh) return;
      state.vehicles = state.vehicles.filter((v) => v.id !== id);
      // Unassign any driver linked to this vehicle
      state.drivers.forEach((d) => {
        if (d.assignedVehicleId === id) d.assignedVehicleId = null;
      });
      // Remove maintenance records for deleted vehicle
      state.maintenance = state.maintenance.filter((m) => m.vehicleId !== id);
      this.addActivity(`Removed vehicle ${veh.name}`, `${veh.registration} deleted from fleet`, 'red');
      saveState();
    },

    // Drivers CRUD & Assignment
    saveDriver(payload, editId = null) {
      let targetDriverId = editId;
      let prevVehicleId = null;

      if (editId) {
        const idx = state.drivers.findIndex((d) => d.id === editId);
        if (idx !== -1) {
          prevVehicleId = state.drivers[idx].assignedVehicleId || null;
          state.drivers[idx] = { ...state.drivers[idx], ...payload };
          this.addActivity(`Updated driver ${payload.name}`, `Status: ${payload.availability}`, 'blue');
        }
      } else {
        targetDriverId = uid('drv');
        const newDrv = {
          id: targetDriverId,
          tripsCompleted: 0,
          safetyScore: 100,
          lastActivity: 'Newly onboarded to fleet',
          ...payload
        };
        if (!newDrv.lastActivity) newDrv.lastActivity = 'Newly onboarded to fleet';
        state.drivers.unshift(newDrv);
        this.addActivity(`Onboarded driver ${newDrv.name}`, `License ${newDrv.license}`, 'green');
      }

      const nextVehicleId = payload.assignedVehicleId || null;
      const updateActivity = editId ? prevVehicleId !== nextVehicleId && !payload.lastActivity : !payload.lastActivity;
      this.syncVehicleAssignment(targetDriverId, nextVehicleId, updateActivity);
      saveState();
    },

    syncVehicleAssignment(driverId, vehicleId, updateActivity = true) {
      // Clear previous vehicle assigned to this driver
      state.vehicles.forEach((v) => {
        if (v.assignedDriverId === driverId && v.id !== vehicleId) {
          v.assignedDriverId = null;
        }
      });

      const driver = state.drivers.find((d) => d.id === driverId);
      if (!driver) return;

      if (vehicleId) {
        // Clear previous driver on that vehicle
        state.drivers.forEach((d) => {
          if (d.id !== driverId && d.assignedVehicleId === vehicleId) {
            d.assignedVehicleId = null;
          }
        });
        const veh = state.vehicles.find((v) => v.id === vehicleId);
        if (veh) {
          veh.assignedDriverId = driverId;
          driver.assignedVehicleId = vehicleId;
          if (updateActivity) {
            driver.lastActivity = `Assigned to ${veh.name} (${veh.registration})`;
          }
        }
      } else {
        driver.assignedVehicleId = null;
      }
    },

    assignVehicleToDriver(driverId, vehicleId) {
      const driver = state.drivers.find((d) => d.id === driverId);
      const veh = state.vehicles.find((v) => v.id === vehicleId);
      this.syncVehicleAssignment(driverId, vehicleId || null);
      if (driver) {
        if (veh) {
          this.addActivity(`Assigned ${veh.name} to ${driver.name}`, `Registration ${veh.registration}`, 'blue');
        } else {
          driver.lastActivity = 'Vehicle unassigned';
          this.addActivity(`Unassigned vehicle from ${driver.name}`, 'Driver now available in pool', 'amber');
        }
      }
      saveState();
    },

    deleteDriver(id) {
      const drv = state.drivers.find((d) => d.id === id);
      if (!drv) return;
      state.drivers = state.drivers.filter((d) => d.id !== id);
      state.vehicles.forEach((v) => {
        if (v.assignedDriverId === id) v.assignedDriverId = null;
      });
      this.addActivity(`Removed driver ${drv.name}`, `License ${drv.license}`, 'red');
      saveState();
    },

    // Maintenance CRUD
    saveMaintenance(payload, editId = null) {
      const veh = state.vehicles.find((v) => v.id === payload.vehicleId);
      if (editId) {
        const idx = state.maintenance.findIndex((m) => m.id === editId);
        if (idx !== -1) {
          state.maintenance[idx] = { ...state.maintenance[idx], ...payload };
          this.addActivity(`Updated service for ${veh ? veh.name : 'Vehicle'}`, `${payload.serviceType} (${payload.status})`, 'amber');
        }
      } else {
        const record = {
          id: uid('mnt'),
          ...payload
        };
        state.maintenance.unshift(record);
        if (veh && payload.status === 'In Progress') {
          veh.status = 'Maintenance';
        }
        this.addActivity(`Scheduled ${payload.serviceType}`, `${veh ? veh.name : 'Vehicle'} on ${payload.scheduledDate}`, 'amber');
        this.addNotification('Maintenance Scheduled', `${payload.serviceType} for ${veh ? veh.name : 'vehicle'} on ${payload.scheduledDate}.`, 'info');
      }
      saveState();
    },

    completeMaintenance(id) {
      const rec = state.maintenance.find((m) => m.id === id);
      if (!rec) return;
      rec.status = 'Completed';
      const veh = state.vehicles.find((v) => v.id === rec.vehicleId);
      if (veh && veh.status === 'Maintenance') {
        veh.status = 'Active';
      }
      this.addActivity(`Completed ${rec.serviceType}`, `${veh ? veh.name : 'Vehicle'} returned to active fleet`, 'green');
      this.addNotification('Service Completed', `${veh ? veh.name : 'Vehicle'} completed ${rec.serviceType} and is ready for dispatch.`, 'success');
      saveState();
    },

    deleteMaintenance(id) {
      const rec = state.maintenance.find((m) => m.id === id);
      if (!rec) return;
      state.maintenance = state.maintenance.filter((m) => m.id !== id);
      saveState();
    },

    // Trips
    addTrip(payload) {
      const veh = state.vehicles.find((v) => v.id === payload.vehicleId);
      const drv = state.drivers.find((d) => d.id === payload.driverId);
      const trip = {
        id: uid('trp'),
        date: offsetDate(0),
        ...payload
      };
      state.trips.unshift(trip);
      if (veh) {
        veh.mileage = Number(veh.mileage) + Number(payload.distance);
        if (payload.status === 'In Progress') veh.status = 'Active';
      }
      if (drv) {
        drv.tripsCompleted = Number(drv.tripsCompleted || 0) + (payload.status === 'Completed' ? 1 : 0);
        drv.availability = payload.status === 'In Progress' ? 'On Trip' : 'Available';
        drv.lastActivity = `${payload.status === 'In Progress' ? 'On route:' : 'Completed:'} ${payload.route}`;
      }
      this.addActivity(
        `Trip logged: ${payload.route}`,
        `${veh ? veh.name : 'Vehicle'} • ${drv ? drv.name : 'Driver'} (${payload.distance} ${state.preferences.distanceUnit})`,
        payload.status === 'Completed' ? 'green' : 'blue'
      );
      saveState();
    },

    advanceTelemetryTick() {
      let changed = false;
      state.vehicles.forEach((v) => {
        if (v.status !== 'Active' || !v.telemetry) return;
        const t = v.telemetry;
        if (!t.origin || !t.destination) return;
        let next = Number(t.progress || 0) + 0.035;
        if (next >= 1) next = 0.08;
        t.progress = Number(next.toFixed(3));
        t.speed = Math.max(38, Math.min(78, Math.round((t.speed || 55) + (Math.random() * 8 - 4))));
        const remMin = Math.max(12, Math.round((1 - t.progress) * 140));
        t.eta = remMin >= 60 ? `${Math.floor(remMin / 60)}h ${remMin % 60}m` : `${remMin}m`;
        v.mileage = Number(v.mileage) + 2;
        changed = true;
      });
      if (changed) saveState();
      return changed;
    }
  };

  global.FleetStore = Store;
})(window);
