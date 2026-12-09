// Controls and readouts. Knows about the DOM but nothing about the physics: it reports
// what the user did through callbacks, and main.js decides what that means.
(function (root) {
  "use strict";

  const ADD_STEP = 10; // particles added/removed per button press

  // handlers: { onTemperature(T), onBoxSide(side) → side actually used,
  //             onAdd(k, n), onRemove(k, n), onEnergy("exothermic"|"endothermic"),
  //             onPauseToggle() → isPaused, onReset(), onSpeed(x) }
  function init(species, handlers) {
    const $ = (id) => document.getElementById(id);

    // Legend under the box
    $("legend").innerHTML = "";
    species.forEach((s) => {
      const li = document.createElement("li");
      const dot = document.createElement("span");
      dot.className = "swatch";
      const d = 2 * s.drawRadius;
      Object.assign(dot.style, { width: `${d}px`, height: `${d}px`, background: s.colour });
      li.append(dot, document.createTextNode(s.name));
      $("legend").append(li);
    });

    // Legend above the line graph
    $("chart-legend").innerHTML =
      species.map((s) => `<li><span class="line" style="border-color:${s.colour}"></span>${s.name}</li>`).join("") +
      `<li><span class="line dashed"></span>predicted at equilibrium</li>`;

    // One row per species: swatch + name, Remove 10, Add 10
    const tbody = $("species-table").querySelector("tbody");
    tbody.innerHTML = "";
    const rowButtons = species.map((s, k) => {
      const tr = document.createElement("tr");
      const swatch = `<span class="swatch" style="width:12px;height:12px;background:${s.colour}"></span>`;
      tr.innerHTML = `<td>${swatch} ${s.name}</td>
        <td><button type="button">Remove ${ADD_STEP}</button></td>
        <td><button type="button">Add ${ADD_STEP}</button></td>`;
      const [remove, add] = tr.querySelectorAll("button");
      remove.setAttribute("aria-label", `Remove ${ADD_STEP} ${s.name}`);
      add.setAttribute("aria-label", `Add ${ADD_STEP} ${s.name}`);
      remove.addEventListener("click", () => handlers.onRemove(k, ADD_STEP));
      add.addEventListener("click", () => handlers.onAdd(k, ADD_STEP));
      tbody.append(tr);
      return { add, remove };
    });

    // Numbers table (the accessible twin of the graph)
    const numbersBody = $("numbers-body");
    numbersBody.innerHTML = species.map((s) => `<tr><th scope="row">${s.name}</th><td></td><td></td></tr>`).join("");
    const numberCells = [...numbersBody.querySelectorAll("tr")].map((tr) => tr.querySelectorAll("td"));

    const temperature = $("temperature");
    const showTemperature = () => {
      const T = Number(temperature.value);
      $("temperature-out").textContent = `${Math.round(T - 273.15)} °C`;
    };
    temperature.addEventListener("input", () => {
      showTemperature();
      handlers.onTemperature(Number(temperature.value));
    });

    const boxSize = $("box-size");
    boxSize.addEventListener("input", () => {
      const used = handlers.onBoxSide(Number(boxSize.value));
      const limited = used > Number(boxSize.value);
      if (limited) boxSize.value = used;
      $("box-hint").hidden = !limited;
    });

    const energyRadios = document.querySelectorAll('input[name="energy"]');
    energyRadios.forEach((radio) =>
      radio.addEventListener("change", () => {
        if (radio.checked) handlers.onEnergy(radio.value);
      })
    );

    const pause = $("pause");
    pause.addEventListener("click", () => {
      pause.textContent = handlers.onPauseToggle() ? "Play" : "Pause";
    });
    $("reset").addEventListener("click", () => {
      handlers.onReset();
      pause.textContent = "Pause";
      $("box-hint").hidden = true;
    });
    $("speed").addEventListener("change", (e) => handlers.onSpeed(Number(e.target.value)));

    showTemperature();

    const setText = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };

    return {
      // Grey out Add/Remove buttons that would break the limits.
      setButtons(canAdd, canRemove) {
        rowButtons.forEach(({ add, remove }, k) => {
          add.disabled = !canAdd[k];
          remove.disabled = !canRemove[k];
        });
      },
      // ΔH of each version at the current temperature, kJ/mol.
      setEnthalpies({ exothermic, endothermic }) {
        const fmt = (x) => `ΔH = ${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(0)} kJ/mol`;
        setText($("dh-exothermic"), fmt(exothermic));
        setText($("dh-endothermic"), fmt(endothermic));
      },
      setNumbers(counts, predicted) {
        counts.forEach((c, k) => {
          setText(numberCells[k][0], String(c));
          setText(numberCells[k][1], String(Math.round(predicted[k])));
        });
      },
      setStatus(text) {
        setText($("shift-status"), text);
      },
      // Put the controls back to given values (used by Reset).
      setControls({ temperatureK, boxSide, reaction }) {
        temperature.value = temperatureK;
        boxSize.value = boxSide;
        energyRadios.forEach((radio) => (radio.checked = radio.value === reaction.id));
        $("speed").value = "1";
        showTemperature();
      },
    };
  }

  root.Ui = { init };
})(globalThis);
