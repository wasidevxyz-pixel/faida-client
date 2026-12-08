document.addEventListener('DOMContentLoaded', () => {
    const message = document.getElementById('accessMessage');
    const controls = document.getElementById('accessControls');
    const list = document.getElementById('parameterList');
    const saveButton = document.getElementById('saveParameters');
    let parameters = [];

    function updateCounts() {
        const enabledCount = parameters.filter((parameter) => parameter.enabled).length;
        document.getElementById('parameterCount').textContent =
            `${enabledCount} of ${parameters.length} parameters enabled`;

        list.querySelectorAll('.parameter-category').forEach((section) => {
            const category = section.dataset.category;
            const categoryParameters = parameters.filter((parameter) => parameter.category === category);
            const categoryEnabledCount = categoryParameters.filter((parameter) => parameter.enabled).length;
            section.querySelector('[data-category-count]').textContent =
                `${categoryEnabledCount} of ${categoryParameters.length} enabled`;
        });
    }

    function showMessage(text, kind) {
        message.textContent = text;
        message.className = `alert alert-${kind}`;
        message.classList.remove('d-none');
    }

    function renderParameters(search = '') {
        const query = search.trim().toLowerCase();
        const expandedCategories = new Set(
            Array.from(list.querySelectorAll('.parameter-category'))
                .filter((section) => !section.querySelector('.category-body').hidden)
                .map((section) => section.dataset.category)
        );
        const isFirstRender = list.childElementCount === 0;
        const categories = new Map();

        parameters.forEach((parameter) => {
            if (
                !parameter.label.toLowerCase().includes(query) &&
                !parameter.key.toLowerCase().includes(query) &&
                !parameter.category.toLowerCase().includes(query)
            ) return;

            if (!categories.has(parameter.category)) categories.set(parameter.category, []);
            categories.get(parameter.category).push(parameter);
        });

        list.replaceChildren();

        categories.forEach((categoryParameters, category) => {
            const section = document.createElement('section');
            section.className = 'parameter-category card';
            section.dataset.category = category;

            const header = document.createElement('div');
            header.className = 'card-header d-flex flex-wrap gap-2 align-items-center justify-content-between';

            const titleGroup = document.createElement('div');
            titleGroup.className = 'd-flex flex-wrap align-items-center gap-2';

            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'btn btn-sm btn-link p-0 text-decoration-none category-toggle';
            const expanded = expandedCategories.has(category) ||
                (isFirstRender && category === categories.keys().next().value);
            toggle.setAttribute('aria-expanded', String(expanded));

            const icon = document.createElement('i');
            icon.className = `fas fa-chevron-${expanded ? 'down' : 'right'} me-2`;
            const categoryTitle = document.createElement('strong');
            categoryTitle.textContent = category;
            toggle.append(icon, categoryTitle);

            const count = document.createElement('span');
            count.className = 'badge text-bg-light';
            count.dataset.categoryCount = '';

            titleGroup.append(toggle, count);
            header.append(titleGroup);

            const actions = document.createElement('div');
            actions.className = 'd-flex gap-2';
            [
                { label: 'Enable section', value: 'enable', className: 'btn btn-sm btn-outline-primary' },
                { label: 'Disable section', value: 'disable', className: 'btn btn-sm btn-outline-secondary' }
            ].forEach(({ label, value, className }) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = className;
                button.dataset.categoryAction = value;
                button.dataset.category = category;
                button.textContent = label;
                actions.append(button);
            });
            header.append(actions);

            const body = document.createElement('div');
            body.className = 'category-body row g-2 p-3';
            body.hidden = !expanded;

            categoryParameters.forEach((parameter) => {
                const column = document.createElement('div');
                column.className = 'col-sm-6 col-xl-4';

                const card = document.createElement('label');
                card.className = 'parameter-card card h-100 p-3 d-flex flex-row align-items-start gap-2';

                const checkbox = document.createElement('input');
                checkbox.className = 'form-check-input mt-1';
                checkbox.type = 'checkbox';
                checkbox.dataset.rightKey = parameter.key;
                checkbox.checked = parameter.enabled;

                const content = document.createElement('span');
                content.className = 'd-flex flex-column';
                const label = document.createElement('span');
                label.textContent = parameter.label;
                const key = document.createElement('span');
                key.className = 'parameter-key';
                key.textContent = parameter.key;
                content.append(label, key);
                card.append(checkbox, content);
                column.append(card);
                body.append(column);
            });

            section.append(header, body);
            list.append(section);
        });

        if (categories.size === 0) {
            const emptyMessage = document.createElement('div');
            emptyMessage.className = 'text-muted small';
            emptyMessage.textContent = 'No matching parameters.';
            list.append(emptyMessage);
        }
        updateCounts();
    }

    async function loadParameters() {
        try {
            const response = await fetch('/api/v1/access-parameters', {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            const result = await response.json();
            if (response.status === 403) {
                controls.classList.add('d-none');
                showMessage('Access Parameters can only be viewed and changed by the super-admin.', 'warning');
                return;
            }
            if (!response.ok || !result.success || !Array.isArray(result.data)) {
                throw new Error(result.message || 'Unable to load access parameters.');
            }

            parameters = result.data.map((parameter) => ({
                key: String(parameter.key),
                label: String(parameter.label),
                category: String(parameter.category || 'Other'),
                enabled: parameter.enabled === true
            }));
            renderParameters();
            saveButton.disabled = false;
        } catch (error) {
            controls.classList.add('d-none');
            showMessage(error.message || 'Unable to load access parameters.', 'danger');
        }
    }

    document.getElementById('parameterSearch').addEventListener('input', (event) => {
        renderParameters(event.target.value);
    });

    list.addEventListener('change', (event) => {
        const checkbox = event.target.closest('input[data-right-key]');
        if (!checkbox) return;

        const parameter = parameters.find(({ key }) => key === checkbox.dataset.rightKey);
        if (parameter) {
            parameter.enabled = checkbox.checked;
            updateCounts();
        }
    });

    list.addEventListener('click', (event) => {
        const toggle = event.target.closest('.category-toggle');
        if (toggle) {
            const section = toggle.closest('.parameter-category');
            const body = section.querySelector('.category-body');
            const expanded = body.hidden;
            body.hidden = !expanded;
            toggle.setAttribute('aria-expanded', String(expanded));
            toggle.querySelector('i').className = `fas fa-chevron-${expanded ? 'down' : 'right'} me-2`;
            return;
        }

        const categoryButton = event.target.closest('button[data-category-action]');
        if (!categoryButton) return;

        const enabled = categoryButton.dataset.categoryAction === 'enable';
        parameters
            .filter((parameter) => parameter.category === categoryButton.dataset.category)
            .forEach((parameter) => { parameter.enabled = enabled; });
        renderParameters(document.getElementById('parameterSearch').value);
    });

    document.getElementById('enableAll').addEventListener('click', () => {
        parameters.forEach((parameter) => { parameter.enabled = true; });
        renderParameters(document.getElementById('parameterSearch').value);
    });

    document.getElementById('disableAll').addEventListener('click', () => {
        parameters.forEach((parameter) => { parameter.enabled = false; });
        renderParameters(document.getElementById('parameterSearch').value);
    });

    saveButton.addEventListener('click', async () => {
        saveButton.disabled = true;
        try {
            const response = await fetch('/api/v1/access-parameters', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({
                    enabledRights: parameters.filter((parameter) => parameter.enabled).map((parameter) => parameter.key)
                })
            });
            const result = await response.json();
            if (!response.ok || !result.success) {
                throw new Error(result.message || 'Unable to save access parameters.');
            }
            showMessage('Access parameters saved. Disabled rights were removed from all groups.', 'success');
        } catch (error) {
            showMessage(error.message || 'Unable to save access parameters.', 'danger');
        } finally {
            saveButton.disabled = false;
        }
    });

    loadParameters();
});
