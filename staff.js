"use strict";

const adminViews = ["appointments", "services", "slots"];
let currentStaffView = "appointments";
let editingService = null;
const serviceDialog = document.getElementById("service-dialog");
const serviceForm = document.getElementById("service-form");
const slotDialog = document.getElementById("slot-dialog");
const slotForm = document.getElementById("slot-form");

function showStaffView(view = currentStaffView) {
    currentStaffView = view;
    for (const key of adminViews) document.getElementById("admin-" + key).hidden = key !== view;
    for (const button of document.querySelectorAll("[data-admin-view]")) {
        button.setAttribute("aria-pressed", String(button.dataset.adminView === view));
    }
    if (view === "appointments") loadAdminAppointments();
    if (view === "services") loadAdminServices();
    if (view === "slots") loadAdminSlots();
}

function localDateKey(value = new Date()) {
    const date = new Date(value);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

let adminAppointmentRequest = 0;

async function loadAdminAppointments() {
    const request = ++adminAppointmentRequest;
    const date = document.getElementById("admin-date-filter").value;
    document.getElementById("admin-appointment-list").replaceChildren();
    status("admin-appointments-status", "Loading clinic bookings…");
    try {
        const result = await api("/admin/appointments");
        if (request !== adminAppointmentRequest) return;
        let shown = result.data;
        if (date) shown = result.data.filter((appointment) => localDateKey(appointment.startsAt) === date);
        const list = document.getElementById("admin-appointment-list");
        list.replaceChildren();
        for (const appointment of sortByTime(shown)) {
            list.appendChild(appointmentCard(appointment, true));
        }
        if (shown.length) {
            status("admin-appointments-status");
        } else {
            status("admin-appointments-status", "No appointments found.");
        }
    } catch (error) {
        if (request === adminAppointmentRequest) status("admin-appointments-status", error.message, true);
    }
}

function staffAppointmentActions(appointment) {
    const actions = element("div", "record-actions");
    if (appointment.status === "pending" && futureVisit(appointment)) {
        actions.append(makeButton("Confirm", () => setStaffStatus(appointment, "confirmed"), "primary"));
    }
    if (appointment.status === "confirmed" && !futureVisit(appointment)) {
        actions.append(makeButton("Mark complete", () => setStaffStatus(appointment, "completed"), "primary"));
    }
    if (appointment.status === "pending" || appointment.status === "confirmed") {
        actions.append(makeButton("Cancel", () => setStaffStatus(appointment, "cancelled"), "subtle"));
    }
    return actions;
}

function setStaffStatus(appointment, nextStatus) {
    const verb = { confirmed: "Confirm", completed: "Complete", cancelled: "Cancel" }[nextStatus];
    confirmAction(
        verb + " this appointment?",
        appointment.serviceName + " for " + appointment.petName + " on " + dateLabel(appointment.startsAt) + ".",
        verb + " appointment",
        async () => {
            await api("/admin/appointments/" + appointment.id, "PUT", { status: nextStatus });
            await loadAdminAppointments();
            status("notification", "Appointment status updated.");
        },
        nextStatus === "cancelled"
    );
}

async function loadAdminServices() {
    document.getElementById("admin-service-list").replaceChildren();
    status("admin-services-status", "Loading services…");
    try {
        const result = await api("/admin/services");
        const services = result.data;
        const list = document.getElementById("admin-service-list");
        list.replaceChildren();
        for (const service of services) {
            list.appendChild(adminServiceCard(service));
        }
        if (services.length) {
            status("admin-services-status");
        } else {
            status("admin-services-status", "No services have been added.");
        }
    } catch (error) {
        status("admin-services-status", error.message, true);
    }
}

function adminServiceCard(service) {
    const card = element("article", "record-card");
    const body = element("div");
    const heading = element("div", "record-heading");
    heading.append(element("h3", "", service.name));
    if (!service.active) heading.append(element("span", "status-badge status-inactive", "Inactive"));
    body.append(heading, element("p", "record-detail", service.description), element("p", "record-detail", service.durationMinutes + " min · " + costLabel(service.price)));
    const actions = element("div", "record-actions");
    actions.append(makeButton("Edit", () => openService(service)));
    if (service.active) {
        actions.append(makeButton("Deactivate", () => confirmServiceRemoval(service), "subtle"));
    } else {
        actions.append(makeButton("Reactivate", () => confirmServiceActivation(service)));
    }
    card.append(body, actions);
    return card;
}

function openService(service = null) {
    editingService = service;
    serviceForm.reset();
    status(serviceForm.querySelector("[data-form-message]"));
    const title = document.getElementById("service-dialog-title");
    if (service) {
        title.textContent = "Edit service";
        for (const key of ["name", "description", "durationMinutes", "price"]) field(serviceForm, key).value = service[key];
    } else {
        title.textContent = "Add a service";
    }
    serviceDialog.showModal();
    field(serviceForm, "name").focus();
}

function confirmServiceRemoval(service) {
    confirmAction("Deactivate " + service.name + "?", "This service will be unavailable for new bookings.", "Deactivate service", async () => {
        await api("/admin/services/" + service.id, "DELETE");
        await loadAdminServices();
    }, true);
}

function confirmServiceActivation(service) {
    confirmAction("Reactivate " + service.name + "?", "Owners will see this service in the catalog.", "Reactivate service", async () => {
        await api("/admin/services/" + service.id, "PUT", { active: true });
        await loadAdminServices();
    });
}

async function loadAdminSlots() {
    document.getElementById("admin-slot-list").replaceChildren();
    status("admin-slots-status", "Loading time slots…");
    try {
        const result = await api("/admin/slots");
        const slots = result.data;
        const list = document.getElementById("admin-slot-list");
        list.replaceChildren();
        for (const slot of sortByTime(slots)) {
            list.appendChild(adminSlotCard(slot));
        }
        if (slots.length) {
            status("admin-slots-status");
        } else {
            status("admin-slots-status", "No time slots have been added.");
        }
    } catch (error) {
        status("admin-slots-status", error.message, true);
    }
}

function adminSlotCard(slot) {
    const card = element("article", "record-card");
    const body = element("div");
    const heading = element("div", "record-heading");
    const booked = slot.isBooked;
    heading.append(element("h3", "", slot.serviceName));
    if (booked) heading.append(element("span", "status-badge", "Booked"));
    body.append(heading, element("p", "record-detail record-time", dateLabel(slot.startsAt)));
    card.append(body);
    if (!booked) {
        const actions = element("div", "record-actions");
        actions.append(makeButton("Remove", () => confirmSlotRemoval(slot), "subtle"));
        card.append(actions);
    }
    return card;
}

function confirmSlotRemoval(slot) {
    confirmAction("Remove this time slot?", dateLabel(slot.startsAt) + " will be unavailable for new appointments.", "Remove time slot", async () => {
        await api("/admin/slots/" + slot.id, "DELETE");
        await loadAdminSlots();
    }, true);
}

async function openSlot() {
    slotForm.reset();
    const formMessage = slotForm.querySelector("[data-form-message]");
    const service = field(slotForm, "serviceId");
    status(formMessage);
    const button = slotForm.querySelector("button[type='submit']");
    button.disabled = true;
    selectOptions(service, [], "Loading services…", () => "");
    const now = new Date();
    const time = [String(now.getHours()).padStart(2, "0"), String(now.getMinutes()).padStart(2, "0")].join(":");
    field(slotForm, "startsAt").min = localDateKey(now) + "T" + time;
    slotDialog.showModal();
    try {
        const result = await api("/admin/services");
        if (!slotDialog.open) return;
        const active = result.data.filter((service) => service.active);
        selectOptions(service, active, "Select a service", (record) => record.name);
        button.disabled = !active.length;
        if (!active.length) status(formMessage, "Add an active service before creating time slots.", true);
    } catch (error) {
        status(formMessage, error.message, true);
    }
}

function initStaff() {
    for (const button of document.querySelectorAll("[data-admin-view]")) {
        button.addEventListener("click", () => showStaffView(button.dataset.adminView));
    }
    document.getElementById("admin-date-filter").addEventListener("change", loadAdminAppointments);

    bindForm(serviceForm, async (data) => {
        const details = {
            name: data.get("name").trim(),
            description: data.get("description").trim(),
            durationMinutes: Number(data.get("durationMinutes")),
            price: Number(data.get("price")),
        };
        if (editingService) {
            await api("/admin/services/" + editingService.id, "PUT", details);
        } else {
            await api("/admin/services", "POST", details);
        }
        serviceDialog.close();
        await loadAdminServices();
        status("notification", "Service saved.");
    });

    bindForm(slotForm, async (data) => {
        const date = new Date(data.get("startsAt"));
        if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) throw new Error("Choose a start time in the future.");
        await api("/admin/slots", "POST", { serviceId: Number(data.get("serviceId")), startsAt: date.toISOString() });
        slotDialog.close();
        await loadAdminSlots();
        status("notification", "Time slot added.");
    });
}
