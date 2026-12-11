"use strict";

const homePage = Boolean(document.getElementById("appointments-view"));
const views = ["appointments", "pets", "account", "admin"];
const statusLabels = {
    pending: "Pending",
    confirmed: "Confirmed",
    completed: "Completed",
    cancelled: "Cancelled",
};
const money = new Intl.NumberFormat("en-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const visitDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const state = {
    user: null,
    servicesLoaded: false,
    pets: [],
    appointments: [],
    appointmentsFilter: "upcoming",
    booking: null,
    returnToBooking: null,
    editingPet: null,
    confirmationAction: null,
};

const bookingDialog = document.getElementById("booking-dialog");
const bookingForm = document.getElementById("booking-form");
const petDialog = document.getElementById("pet-dialog");
const petForm = document.getElementById("pet-form");
const accountForm = document.getElementById("account-form");
const actionDialog = document.getElementById("action-dialog");
const actionForm = document.getElementById("action-form");
const field = (form, name) => form.elements.namedItem(name);

async function api(path, method = "GET", body) {
    const options = { method, credentials: "include", headers: { Accept: "application/json" } };
    if (body !== undefined) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(`${API}/api${path}`, options);
    } catch {
        throw new Error("Cannot connect to server. Is the backend running?");
    }
    if (response.status === 204) return null;
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) {
        let message = "Request failed";
        if (payload && payload.message) message = payload.message;
        const error = new Error(message);
        error.status = response.status;
        throw error;
    }
    return payload;
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function makeButton(label, onClick, variant = "outline") {
    const button = element("button", "button small " + variant, label);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
}

function status(container, message = "", isError = false) {
    let node = container;
    if (typeof container === "string") node = document.getElementById(container);
    node.textContent = message;
    node.hidden = !message;
    node.classList.toggle("error", isError);
}

function dateLabel(value) {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return "Time unavailable";
    return visitDate.format(date);
}

function costLabel(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
        return "Price unavailable";
    }
    return money.format(Number(value)) + " L.E";
}

function futureVisit(appointment) {
    return new Date(appointment.startsAt).getTime() > Date.now();
}

function badge(appointmentStatus) {
    if (Object.hasOwn(statusLabels, appointmentStatus)) {
        return element("span", "status-badge status-" + appointmentStatus, statusLabels[appointmentStatus]);
    }
    return element("span", "status-badge", "Unknown");
}

function selectOptions(select, records, placeholder, label, selected) {
    select.replaceChildren(new Option(placeholder, ""));
    for (const record of records) select.append(new Option(label(record), String(record.id)));
    if (selected) {
        select.value = String(selected);
    } else {
        select.value = "";
    }
    return select.value;
}

function renderIdentity() {
    const user = state.user;
    const isOwner = Boolean(user && user.role === "user");
    const isStaff = Boolean(user && user.role === "admin");
    for (const node of document.querySelectorAll("[data-guest]")) node.hidden = Boolean(user);
    for (const node of document.querySelectorAll("[data-member]")) node.hidden = !user;
    for (const node of document.querySelectorAll("[data-owner]")) node.hidden = !isOwner;
    for (const node of document.querySelectorAll("[data-booker]")) node.hidden = isStaff;
    for (const node of document.querySelectorAll("[data-staff]")) node.hidden = !isStaff;
}

async function loadAccount() {
    try {
        const { user } = await api("/auth/me");
        state.user = user;
        renderIdentity();
    } catch (error) {
        if (error.status === 401) return true;
        status("notification", error.message, true);
        console.error(error);
        return false;
    }
    return true;
}

function goTo(view) {
    if (view === "home") {
        if (homePage) window.location.assign("/");
        else window.scrollTo({ top: 0 });
        return;
    }
    if (!state.user) {
        displayAuth("login", view);
        return;
    }
    if (view === "admin" && state.user.role !== "admin") return;
    if (state.user.role === "admin" && (view === "appointments" || view === "pets")) view = "admin";
    if (!homePage) {
        setReturnPage(view);
        window.location.assign("home.html");
        return;
    }

    status("notification");
    for (const key of views) {
        document.getElementById(key + "-view").hidden = key !== view;
    }
    for (const button of document.querySelectorAll(".primary-nav button")) {
        if (button.dataset.action === view) {
            button.setAttribute("aria-current", "page");
        } else {
            button.removeAttribute("aria-current");
        }
    }
    window.scrollTo({ top: 0 });
    document.getElementById(view + "-title").focus({ preventScroll: true });

    if (view === "appointments") loadAppointments();
    if (view === "pets") loadPets();
    if (view === "account") populateAccount();
    if (view === "admin") showStaffView();
}

function browseServices() {
    if (homePage) {
        window.location.assign("index.html#services");
        return;
    }
    document.getElementById("services").scrollIntoView();
    document.getElementById("services-title").focus({ preventScroll: true });
}

function displayAuth(mode, page = "") {
    setReturnPage(page);
    if (mode === "signup") {
        window.location.assign("signup.html");
    } else {
        window.location.assign("login.html");
    }
}

function showHomePage() {
    const page = getReturnPage();
    setReturnPage();
    let startPage = "appointments";
    if (state.user.role === "admin") startPage = "admin";
    const booking = /^booking(?::([1-9]\d*))?$/.exec(page);
    if (booking && state.user.role === "user") {
        goTo(startPage);
        openBooking({ serviceId: booking[1] });
    } else if (views.includes(page) && (page !== "admin" || state.user.role === "admin")) {
        goTo(page);
    } else {
        goTo(startPage);
    }
}

async function logout() {
    try {
        await api("/auth/logout", "POST");
        setReturnPage();
        window.location.replace("/");
    } catch (error) {
        status("notification", error.message, true);
    }
}

function populateAccount() {
    field(accountForm, "name").value = state.user.name;
    field(accountForm, "email").value = state.user.email;
    field(accountForm, "currentPassword").value = "";
    status(accountForm.querySelector("[data-form-message]"));
    syncAccountPasswordField();
}

function syncAccountPasswordField() {
    const email = field(accountForm, "email").value.trim().toLowerCase();
    const changed = !state.user || email !== state.user.email.toLowerCase();
    document.getElementById("account-password-field").hidden = !changed;
    field(accountForm, "currentPassword").required = changed;
}

function bindForm(form, submit, onSettled) {
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (form.dataset.submitting) return;
        const submitButton = form.querySelector("button[type='submit']");
        const message = form.querySelector("[data-form-message]");
        status(message);
        form.dataset.submitting = "true";
        submitButton.disabled = true;
        try {
            await submit(new FormData(form), message);
        } catch (error) {
            status(message, error.message, true);
        } finally {
            delete form.dataset.submitting;
            submitButton.disabled = false;
            if (onSettled) onSettled();
        }
    });
}

function serviceGlyph(name) {
    if (/vacci|prevent/i.test(name)) return "✧";
    if (/dental|teeth/i.test(name)) return "◇";
    if (/follow|consult/i.test(name)) return "♡";
    return "+";
}

async function getServices() {
    const result = document.getElementById("result");
    status("service-status", "Loading services...");
    try {
        const response = await fetch(`${API}/api/services`, {
            method: 'GET',
            credentials: 'include'
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data || !Array.isArray(data.data)) {
            let message = 'Failed to fetch services';
            if (data && data.message) message = data.message;
            throw new Error(message);
        }

        result.innerHTML = '';
        data.data.forEach(service => {
            const card = document.createElement("article");
            card.className = "service-card";
            card.dataset.serviceName = service.name.toLowerCase();
            card.innerHTML = `
                <span class="service-icon" aria-hidden="true">${serviceGlyph(service.name)}</span>
                <h3>${esc(service.name)}</h3>
                <p class="service-description">${esc(service.description)}</p>
                <div class="service-meta">
                    <span>${esc(service.durationMinutes)} min</span>
                    <span class="service-price">${esc(costLabel(service.price))}</span>
                </div>
                <div class="service-actions" data-booker>
                    <button type="button" class="button small primary">Book this service</button>
                </div>`;
            const button = card.querySelector("button");
            button.setAttribute("aria-label", "Book this service, " + service.name);
            button.addEventListener("click", () => openBooking({ serviceId: service.id }));
            card.querySelector("[data-booker]").hidden = Boolean(state.user && state.user.role === "admin");
            result.appendChild(card);
        });
        state.servicesLoaded = true;
        renderServices();
    } catch (error) {
        let msg = error.message;
        if (error instanceof TypeError) msg = 'Cannot connect to server. Is the backend running?';
        status("service-status", msg, true);
        console.error('Error fetching services:', error);
    }
}

function renderServices() {
    if (!state.servicesLoaded) return;
    const query = document.getElementById("service-search").value.trim().toLowerCase();
    let count = 0;
    for (const card of document.getElementById("result").children) {
        const match = card.dataset.serviceName.includes(query);
        card.hidden = !match;
        if (match) count++;
    }
    const countLabel = document.getElementById("service-count");
    if (query && count === 1) {
        countLabel.textContent = "1 matching service";
    } else if (query && count > 1) {
        countLabel.textContent = count + " matching services";
    } else {
        countLabel.textContent = "";
    }
    if (count > 0) {
        status("service-status");
    } else if (query) {
        status("service-status", "No services match your search.");
    } else {
        status("service-status", "No services available.");
    }
}

async function loadPets() {
    document.getElementById("pet-list").replaceChildren();
    status("pets-status", "Loading pets...");
    try {
        const result = await api("/pets");
        state.pets = result.data;
        renderPets();
    } catch (error) {
        status("pets-status", error.message, true);
    }
}

function renderPets() {
    const list = document.getElementById("pet-list");
    list.replaceChildren();
    for (const pet of state.pets) {
        const card = element("article", "service-card pet-card");
        const icon = element("span", "service-icon", pet.name.trim().slice(0, 1).toUpperCase());
        icon.setAttribute("aria-hidden", "true");
        const description = [];
        if (pet.species) description.push(pet.species);
        if (pet.breed) description.push(pet.breed);
        if (pet.ageYears !== null && pet.ageYears !== undefined) description.push(pet.ageYears + " yr");
        const actions = element("div", "service-actions");
        const edit = makeButton("Edit", () => openPet(pet));
        const remove = makeButton("Remove", () => confirmPetRemoval(pet), "subtle");
        edit.setAttribute("aria-label", "Edit " + pet.name);
        remove.setAttribute("aria-label", "Remove " + pet.name);
        actions.append(edit, remove);
        card.append(icon, element("h3", "", pet.name), element("p", "service-description", description.join(" · ")), actions);
        list.appendChild(card);
    }
    if (state.pets.length) {
        status("pets-status");
    } else {
        status("pets-status", "Add a pet profile before requesting a visit.");
    }
}

function openPet(pet = null) {
    if (!state.user || state.user.role !== "user") return;
    state.editingPet = pet;
    petForm.reset();
    status(petForm.querySelector("[data-form-message]"));
    const title = document.getElementById("pet-dialog-title");
    if (pet) {
        title.textContent = "Edit pet profile";
        for (const key of ["name", "species", "breed", "ageYears"]) {
            const input = field(petForm, key);
            if (pet[key] === null || pet[key] === undefined) {
                input.value = "";
            } else {
                input.value = pet[key];
            }
        }
    } else {
        title.textContent = "Add a pet";
    }
    petDialog.showModal();
    field(petForm, "name").focus();
}

function confirmPetRemoval(pet) {
    confirmAction("Remove " + pet.name + "?", "This removes the pet profile from your account.", "Remove pet", async () => {
        await api("/pets/" + pet.id, "DELETE");
        await loadPets();
    }, true);
}

async function loadAppointments() {
    document.getElementById("appointment-list").replaceChildren();
    status("appointments-status", "Loading appointments...");
    try {
        const result = await api("/appointments");
        state.appointments = result.data;
        renderAppointments();
    } catch (error) {
        status("appointments-status", error.message, true);
    }
}

function upcoming(appointment) {
    return futureVisit(appointment) && (appointment.status === "pending" || appointment.status === "confirmed");
}

function sortByTime(appointments, ascending = true) {
    let order = 1;
    if (!ascending) order = -1;
    return appointments.sort((left, right) => order * (new Date(left.startsAt) - new Date(right.startsAt)));
}

function appointmentCard(appointment, staff = false) {
    const card = element("article", "record-card");
    const body = element("div");
    const heading = element("div", "record-heading");
    heading.append(element("h3", "", appointment.serviceName), badge(appointment.status));
    const names = [];
    if (appointment.petName) names.push(appointment.petName);
    if (staff && appointment.ownerName) names.push(appointment.ownerName);
    body.append(heading, element("p", "record-detail", names.join(" · ")), element("p", "record-detail record-time", dateLabel(appointment.startsAt)));
    if (appointment.reference) body.append(element("span", "reference", "Booking " + appointment.reference));
    card.append(body);
    let actions;
    if (staff) {
        actions = staffAppointmentActions(appointment);
    } else {
        actions = ownerAppointmentActions(appointment);
    }
    if (actions.childElementCount) card.append(actions);
    return card;
}

function ownerAppointmentActions(appointment) {
    const actions = element("div", "record-actions");
    if (upcoming(appointment)) {
        actions.append(
            makeButton("Reschedule", () => openBooking({ appointment })),
            makeButton("Cancel", () => confirmCancellation(appointment), "subtle")
        );
    }
    if (appointment.status === "completed") {
        actions.append(makeButton("Rebook", () => openBooking({ petId: appointment.petId, serviceId: appointment.serviceId, rebooking: true }), "primary"));
    }
    return actions;
}

function renderAppointments() {
    for (const option of document.querySelectorAll("[data-appointment-filter]")) {
        option.setAttribute("aria-pressed", String(option.dataset.appointmentFilter === state.appointmentsFilter));
    }
    const showUpcoming = state.appointmentsFilter === "upcoming";
    const list = sortByTime(state.appointments.filter((appointment) => upcoming(appointment) === showUpcoming), showUpcoming);
    const container = document.getElementById("appointment-list");
    container.replaceChildren();
    for (const appointment of list) {
        container.appendChild(appointmentCard(appointment));
    }
    if (list.length) {
        status("appointments-status");
    } else if (showUpcoming) {
        status("appointments-status", "You have no upcoming appointments.");
    } else {
        status("appointments-status", "Past visits and cancelled appointments will appear here.");
    }
}

function confirmCancellation(appointment) {
    confirmAction(
        "Cancel this visit?",
        appointment.serviceName + " for " + appointment.petName + " on " + dateLabel(appointment.startsAt) + ".",
        "Cancel visit",
        async () => {
            await api("/appointments/" + appointment.id, "PUT", { status: "cancelled" });
            await loadAppointments();
            status("notification", "Your appointment was cancelled.");
        },
        true
    );
}

async function openBooking(options = {}) {
    let returnPage = "booking";
    if (options.serviceId) returnPage = "booking:" + options.serviceId;
    if (!state.user) {
        displayAuth("login", returnPage);
        return;
    }
    if (state.user.role === "admin") {
        goTo("admin");
        return;
    }
    if (!homePage) {
        setReturnPage(returnPage);
        window.location.assign("home.html");
        return;
    }

    const booking = {
        appointment: options.appointment,
        serviceId: options.serviceId,
        petId: options.petId,
        rebooking: options.rebooking,
    };
    const appointment = booking.appointment;
    const service = field(bookingForm, "serviceId");
    const pet = field(bookingForm, "petId");
    const slot = field(bookingForm, "slotId");
    state.booking = booking;
    bookingForm.reset();
    bookingForm.hidden = false;
    service.disabled = true;
    pet.disabled = true;
    slot.disabled = true;
    selectOptions(service, [], "Loading services…", () => "");
    selectOptions(pet, [], "Loading pet profiles…", () => "");
    selectOptions(slot, [], "Choose a service first", () => "");
    document.getElementById("booking-result").hidden = true;
    document.getElementById("booking-add-pet").hidden = true;
    const title = document.getElementById("booking-title");
    const description = document.getElementById("booking-description");
    const submitButton = document.getElementById("booking-submit");
    if (appointment) {
        title.textContent = "Reschedule visit";
        description.textContent = "Choose a new available time for " + appointment.petName + ".";
        submitButton.textContent = "Save new time";
    } else {
        submitButton.textContent = "Request appointment";
        if (booking.rebooking) {
            title.textContent = "Rebook a visit";
            description.textContent = "Your pet and service have been selected where available. Choose a new visit time.";
        } else {
            title.textContent = "Book a visit";
            description.textContent = "Choose a service, a pet, and an available time.";
        }
    }
    status(bookingForm.querySelector("[data-form-message]"));
    document.getElementById("slot-status").textContent = "";
    updateBookingSubmit();
    if (!bookingDialog.open) bookingDialog.showModal();

    try {
        const [serviceResult, petResult] = await Promise.all([api("/services"), api("/pets")]);
        if (state.booking !== booking || !bookingDialog.open) return;
        const services = serviceResult.data;
        const pets = petResult.data;
        let selectedService = booking.serviceId;
        let selectedPet = booking.petId;
        let bookableServices = services;
        let bookablePets = pets;
        if (appointment) {
            if (!selectedService) selectedService = appointment.serviceId;
            if (!selectedPet) selectedPet = appointment.petId;
            bookableServices = [{ id: appointment.serviceId, name: appointment.serviceName }];
            bookablePets = [{ id: appointment.petId, name: appointment.petName }];
        }
        selectOptions(service, bookableServices, "Select a service", (record) => record.name, selectedService);
        selectOptions(pet, bookablePets, "Select a pet", (record) => record.name, selectedPet);
        service.disabled = Boolean(appointment) || !bookableServices.length;
        pet.disabled = Boolean(appointment) || !bookablePets.length;
        document.getElementById("booking-add-pet").hidden = Boolean(appointment) || pets.length > 0;
        if (booking.rebooking && (!service.value || !pet.value)) {
            status(bookingForm.querySelector("[data-form-message]"), "The previous pet or service is unavailable. Select a current option.", true);
        }
        if (service.value) await loadSlots();
        updateBookingSubmit();
    } catch (error) {
        if (state.booking === booking) status(bookingForm.querySelector("[data-form-message]"), error.message, true);
    }
}

let slotRequest = 0;

async function loadSlots() {
    const booking = state.booking;
    const request = ++slotRequest;
    const button = field(bookingForm, "slotId");
    const serviceId = field(bookingForm, "serviceId").value;
    const message = document.getElementById("slot-status");
    let placeholder = "Choose a service first";
    if (serviceId) placeholder = "Finding available times…";
    selectOptions(button, [], placeholder, () => "");
    button.disabled = true;
    message.textContent = "";
    updateBookingSubmit();
    if (!serviceId) return;

    try {
        const result = await api("/slots?serviceId=" + encodeURIComponent(serviceId));
        if (request !== slotRequest || state.booking !== booking || !bookingDialog.open) return;
        let currentSlotId;
        if (booking && booking.appointment) currentSlotId = booking.appointment.slotId;
        const choices = result.data.filter((slot) => String(slot.id) !== String(currentSlotId));
        if (choices.length) {
            placeholder = "Select an available time";
            message.textContent = "Times use your current time zone.";
        } else {
            placeholder = "No times available";
            message.textContent = "The clinic has no available times for this service.";
        }
        selectOptions(button, choices, placeholder, (slot) => dateLabel(slot.startsAt));
        button.disabled = !choices.length;
    } catch (error) {
        if (request === slotRequest && state.booking === booking) {
            selectOptions(button, [], "Times could not be loaded", () => "");
            message.textContent = error.message;
        }
    }
    updateBookingSubmit();
}

function updateBookingSubmit() {
    const chosen = ["serviceId", "petId", "slotId"].every((name) => field(bookingForm, name).value);
    document.getElementById("booking-submit").disabled = Boolean(bookingForm.dataset.submitting) || !chosen;
}

function renderBookingConfirmation(appointment, updated) {
    bookingForm.hidden = true;
    document.getElementById("booking-description").textContent = "";
    const title = document.getElementById("booking-title");
    if (updated) {
        title.textContent = "New time requested";
    } else {
        title.textContent = "Booking request received";
    }
    document.getElementById("confirmation-message").textContent = "Your visit appears in My appointments. The clinic will review the request.";
    const items = [
        ["Reference", appointment.reference || "—"],
        ["Pet", appointment.petName],
        ["Service", appointment.serviceName],
        ["Visit time", dateLabel(appointment.startsAt)],
        ["Status", statusLabels[appointment.status] || "Pending"],
    ];
    const details = document.getElementById("confirmation-details");
    details.replaceChildren();
    for (const [label, value] of items) {
        const row = element("div");
        row.append(element("dt", "", label), element("dd", "", value));
        details.appendChild(row);
    }
    document.getElementById("booking-result").hidden = false;
    document.getElementById("booking-result").querySelector("button").focus();
}

function addPetForBooking() {
    const draft = {
        petId: field(bookingForm, "petId").value,
        serviceId: field(bookingForm, "serviceId").value,
    };
    if (state.booking) {
        draft.appointment = state.booking.appointment;
        draft.rebooking = state.booking.rebooking;
    }
    state.returnToBooking = draft;
    bookingDialog.close();
    openPet();
}

function confirmAction(title, description, buttonLabel, action, destructive = false) {
    state.confirmationAction = action;
    document.getElementById("action-title").textContent = title;
    document.getElementById("action-description").textContent = description;
    const button = document.getElementById("action-submit");
    button.textContent = buttonLabel;
    button.classList.toggle("danger", destructive);
    button.classList.toggle("primary", !destructive);
    status(actionForm.querySelector("[data-form-message]"));
    actionDialog.showModal();
    actionDialog.querySelector(".dialog-actions [data-close]").focus();
}

function initForms() {
    bindForm(accountForm, async (data, message) => {
        const email = data.get("email").trim();
        const details = { name: data.get("name").trim(), email };
        if (email.toLowerCase() !== state.user.email.toLowerCase()) details.currentPassword = data.get("currentPassword");
        const { user } = await api("/auth/me", "PUT", details);
        state.user = user;
        populateAccount();
        status(message, "Your account details were updated.");
    });

    bindForm(bookingForm, async (data) => {
        const { appointment } = state.booking;
        const details = { slotId: Number(data.get("slotId")) };
        let result;
        try {
            if (appointment) {
                result = await api("/appointments/" + appointment.id, "PUT", details);
            } else {
                details.petId = Number(data.get("petId"));
                details.serviceId = Number(data.get("serviceId"));
                result = await api("/appointments", "POST", details);
            }
        } catch (error) {
            if (error.status === 409) await loadSlots();
            throw error;
        }
        renderBookingConfirmation(result.data, Boolean(appointment));
    }, updateBookingSubmit);

    bindForm(petForm, async (data) => {
        const age = data.get("ageYears");
        const details = {
            name: data.get("name").trim(),
            species: data.get("species").trim(),
            breed: data.get("breed").trim() || null,
            ageYears: null,
        };
        if (age !== "") details.ageYears = Number(age);
        let result;
        if (state.editingPet) {
            result = await api("/pets/" + state.editingPet.id, "PUT", details);
        } else {
            result = await api("/pets", "POST", details);
        }
        const draft = state.returnToBooking;
        state.returnToBooking = null;
        petDialog.close();
        if (draft) {
            draft.petId = result.data.id;
            await openBooking(draft);
        } else {
            await loadPets();
            status("notification", "Pet profile saved.");
        }
    });

    bindForm(actionForm, async () => {
        await state.confirmationAction();
        actionDialog.close();
    });
}

const navigation = {
    home: () => goTo("home"),
    services: browseServices,
    appointments: () => goTo("appointments"),
    pets: () => goTo("pets"),
    admin: () => goTo("admin"),
    account: () => goTo("account"),
    login: () => displayAuth("login"),
    signup: () => displayAuth("signup"),
    logout,
    book: () => openBooking(),
    "add-pet": () => openPet(),
    "add-booking-pet": addPetForBooking,
    "add-service": () => openService(),
    "add-slot": () => openSlot(),
    "view-confirmed-booking": () => {
        bookingDialog.close();
        state.appointmentsFilter = "upcoming";
        goTo("appointments");
    },
};

document.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-close")) {
        const parentDialog = button.closest("dialog");
        if (!parentDialog.querySelector("form[data-submitting]")) parentDialog.close();
        return;
    }

    const action = navigation[button.dataset.action];
    if (typeof action === "function") action();

    if (button.dataset.appointmentFilter) {
        state.appointmentsFilter = button.dataset.appointmentFilter;
        renderAppointments();
    }
});

function initHomePage() {
    initForms();
    initStaff();
    for (const dialog of document.querySelectorAll("dialog")) {
        dialog.addEventListener("cancel", (event) => {
            if (dialog.querySelector("form[data-submitting]")) event.preventDefault();
        });
    }
    petDialog.addEventListener("close", () => {
        if (state.returnToBooking) {
            const draft = state.returnToBooking;
            state.returnToBooking = null;
            openBooking(draft);
        }
    });
    field(bookingForm, "serviceId").addEventListener("change", loadSlots);
    field(bookingForm, "petId").addEventListener("change", updateBookingSubmit);
    field(bookingForm, "slotId").addEventListener("change", updateBookingSubmit);
    field(accountForm, "email").addEventListener("input", syncAccountPasswordField);
}

async function start() {
    const accountChecked = await loadAccount();
    if (!homePage) {
        document.getElementById("service-search").addEventListener("input", renderServices);
        await getServices();
        return;
    }
    if (!accountChecked) return;
    if (!state.user) {
        window.location.replace("login.html");
        return;
    }
    initHomePage();
    showHomePage();
}

start();
