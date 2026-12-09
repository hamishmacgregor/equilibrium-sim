// Controls and readouts. Knows about the DOM but nothing about the physics: it reports
// what the user did through callbacks, and main.js decides what that means.
(function (root) {
  "use strict";

  const ADD_STEP = 10; // particles added/removed per button press

  // handlers: { onTemperature(T), onBoxSide(side), onAdd(k, n), onRemove(k, n),
  //             onEnergy("exothermic"|"endothermic"), onPauseToggle() → isPaused,
  //             onReset(), onSpeed(x) }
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

    // One row per species: swatch, name, count, −10, +10
    const tbody = $("species-table").querySelector("tbody");
    tbody.innerHTML = "";
    const countCells = species.map((s, k) => {
      const tr = document.createElement("tr");
      const swatch = `<span class="swatch" style="width:12px;height:12px;background:${s.colour}"></span>`;
      tr.innerHTML = `<td>${swatch} ${s.name}</td><td class="count">0</td>
        <td><button type="button" aria-label="Remove ${ADD_STEP} ${s.name}">−${ADD_STEP}</button></td>
        <td><button type="button" aria-label="Add ${ADD_STEP} ${s.name}">+${ADD_STEP}</button></td>`;
      const [minus, plus] = tr.querySelectorAll("button");
      minus.addEventListener("click", () => handlers.onRemove(k, ADD_STEP));
      plus.addEventListener("click", () => handlers.onAdd(k, ADD_STEP));
      tbody.append(tr);
      return tr.querySelector(".count");
    });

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
    boxSize.addEventListener("input", () => handlers.onBoxSide(Number(boxSize.value)));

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
    });
    $("speed").addEventListener("change", (e) => handlers.onSpeed(Number(e.target.value)));

    showTemperature();

    return {
      // Called every frame with the current particle counts.
      update(counts) {
        counts.forEach((c, k) => {
          const text = String(c);
          if (countCells[k].textContent !== text) countCells[k].textContent = text;
        });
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
